import type { OrderTracking, PaymentSession, PosReadiness } from '@splash360/contracts';
import type {
  OperationsStore,
  OrderDetail,
  OrderReader,
  PaymentStore,
  TenantWithTheme,
} from '@splash360/db';
import { z } from 'zod';
import type { Hono } from 'hono';
import { apiError } from '../errors';
import type { PaymentGateway } from '../payments/gateway';
import { bearer, tokenMatches } from '../payments/tokens';
import { checkReadiness, type HandshakeDeps } from '../pos/handshake';

export interface PaymentRoutesDeps {
  readonly operations: OperationsStore;
  readonly payments: PaymentStore;
  readonly orders: OrderReader;
  readonly gateway: PaymentGateway | null;
  /** Caisse Splash360 : le paiement attend que la caisse soit prête (ADR 0018). */
  readonly handshake: HandshakeDeps;
}

type Env = { Variables: { tenant: TenantWithTheme } };

/**
 * Contenu du QR code présenté au comptoir : numéro de commande et début de son identifiant.
 * Format provisoire en attendant celui de la caisse Splash360 (questions-en-attente.md).
 */
export function pickupCode(number: number, orderId: string): string {
  return `S360-CMD-${number}-${orderId.slice(0, 8).toUpperCase()}`;
}

/** Paiement et suivi d'une commande par son client (jeton de suivi obligatoire). */
export function registerPaymentRoutes(app: Hono<Env>, deps: PaymentRoutesDeps) {
  app.get('/:subdomain/orders/:orderId', async (c) => {
    const detail = await deps.orders.getOrderDetail(c.get('tenant').id, c.req.param('orderId'));
    // Même réponse qu'une commande inconnue : on ne révèle pas l'existence d'une commande.
    if (!detail || !tokenMatches(bearer(c.req.header('Authorization')), detail.accessTokenHash)) {
      return apiError(c, 'not_found', 'Commande inconnue');
    }
    const body: OrderTracking = {
      orderId: detail.id,
      number: detail.number,
      paymentMethod: detail.paymentMethod,
      pickupCode: pickupCode(detail.number, detail.id),
      status: detail.status as OrderTracking['status'],
      mode: detail.mode,
      estimatedAt: detail.estimatedAt,
      scheduled: detail.requestedSlot !== null,
      totals: detail.totals,
      refundedCents: detail.refundedCents,
      lines: giftLines(detail),
      history: detail.events.map((e) => ({ status: e.status, at: e.at })),
    };
    c.header('Cache-Control', 'no-store');
    return c.json(body);
  });

  /** Jeton de notification push Expo de l'appareil qui suit la commande. */
  app.post('/:subdomain/orders/:orderId/push-token', async (c) => {
    const tenant = c.get('tenant');
    const detail = await deps.orders.getOrderDetail(tenant.id, c.req.param('orderId'));
    if (!detail || !tokenMatches(bearer(c.req.header('Authorization')), detail.accessTokenHash)) {
      return apiError(c, 'not_found', 'Commande inconnue');
    }
    const body = z
      .object({ token: z.string().regex(/^Expo(nent)?PushToken\[[A-Za-z0-9_-]+\]$/) })
      .safeParse(await c.req.json().catch(() => null));
    if (!body.success) return apiError(c, 'invalid_request', 'Jeton de notification invalide');
    await deps.operations.addPushToken(tenant.id, detail.id, body.data.token);
    return c.body(null, 204);
  });

  /** L'application interroge cette route (~1 fois par seconde) avant d'ouvrir le paiement. */
  app.get('/:subdomain/orders/:orderId/pos-readiness', async (c) => {
    const tenant = c.get('tenant');
    const detail = await deps.orders.getOrderDetail(tenant.id, c.req.param('orderId'));
    if (!detail || !tokenMatches(bearer(c.req.header('Authorization')), detail.accessTokenHash)) {
      return apiError(c, 'not_found', 'Commande inconnue');
    }
    const order = await deps.payments.getOrder(tenant.id, detail.id);
    // Paiement en ligne impossible ici : inutile de déposer la commande en caisse,
    // la création du paiement le dira au client.
    const payable =
      deps.gateway !== null && order?.stripeAccountId != null && order.stripeChargesEnabled;
    const state =
      detail.status === 'cancelled'
        ? 'unavailable'
        : payable
          ? await checkReadiness(deps.handshake, tenant.id, detail.id)
          : 'ready';
    const body: PosReadiness = { state };
    c.header('Cache-Control', 'no-store');
    return c.json(body);
  });

  app.post('/:subdomain/orders/:orderId/payment', async (c) => {
    const order = await deps.payments.getOrder(c.get('tenant').id, c.req.param('orderId'));
    if (!order || !tokenMatches(bearer(c.req.header('Authorization')), order.accessTokenHash)) {
      return apiError(c, 'not_found', 'Commande inconnue');
    }
    if (!deps.gateway || !order.stripeAccountId || !order.stripeChargesEnabled) {
      return apiError(
        c,
        'payments_unavailable',
        'Paiement en ligne indisponible pour ce restaurant',
      );
    }
    if (!['pending_payment', 'payment_failed'].includes(order.status)) {
      return apiError(c, 'order_not_payable', 'Cette commande ne peut plus être payée');
    }
    // Jamais de débit avant que la caisse ait déclaré pouvoir accepter la commande.
    const readiness = await checkReadiness(deps.handshake, order.tenantId, order.id);
    if (readiness === 'unavailable') {
      return apiError(c, 'order_not_payable', 'Le restaurant n’a pas pu accepter cette commande');
    }
    if (readiness === 'waiting') {
      return apiError(c, 'pos_not_ready', 'Le restaurant n’a pas encore accepté la commande');
    }
    const intent = await deps.gateway.createPaymentIntent({
      orderId: order.id,
      tenantId: order.tenantId,
      orderNumber: order.number,
      amountCents: order.totalCents,
      applicationFeeCents: order.applicationFeeCents,
      connectedAccountId: order.stripeAccountId,
    });
    if (!(await deps.payments.attachPaymentIntent(order.tenantId, order.id, intent.id))) {
      return apiError(c, 'order_not_payable', 'Cette commande ne peut plus être payée');
    }
    const body: PaymentSession = {
      clientSecret: intent.clientSecret,
      publishableKey: deps.gateway.publishableKey,
      stripeAccountId: order.stripeAccountId,
      amountCents: order.totalCents,
    };
    c.header('Cache-Control', 'no-store');
    return c.json(body);
  });
}

/**
 * Lignes du ticket de suivi (lot 16) : articles offerts par les cadeaux fidélité, une unité libre
 * du produit offert par cadeau dans l'ordre du panier (lot 28).
 */
function giftLines(detail: OrderDetail) {
  const free = detail.lines.map((l) => Math.max(0, l.quantity));
  const units = detail.lines.map(() => 0);
  for (const gift of detail.loyalty?.rewards ?? []) {
    const line = detail.lines.findIndex(
      (l, i) => l.productId === gift.productId && (free[i] ?? 0) > 0,
    );
    if (line < 0) continue;
    free[line] = (free[line] ?? 0) - 1;
    units[line] = (units[line] ?? 0) + 1;
  }
  return detail.lines.map((l, i) => ({
    name: l.name,
    quantity: l.quantity,
    totalCents: l.totalCents,
    options: l.options.map((o) => o.name),
    note: l.note,
    gift: (units[i] ?? 0) > 0,
    giftUnits: units[i] ?? 0,
  }));
}
