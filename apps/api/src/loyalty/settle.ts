import type { LoyaltyProvider } from '@splash360/api-loyalty';
import { cents, pointsForAmount } from '@splash360/core';
import type { OrderReader, PaymentStore, TenantStore } from '@splash360/db';

/**
 * Commande payée : points crédités et cadeaux consommés chez le fournisseur, une seule fois
 * (le fournisseur est idempotent par commande ; la commande est marquée une fois réglée).
 */
export async function settleLoyalty(
  deps: {
    readonly loyalty?: LoyaltyProvider | undefined;
    readonly tenants: TenantStore;
    readonly orders: OrderReader;
    readonly payments: PaymentStore;
    readonly log: (message: string, data?: Record<string, unknown>) => void;
  },
  tenantId: string,
  orderId: string,
  /** Statut qui déclenche le règlement : « paid » en ligne, « completed » sur place. */
  trigger: string,
): Promise<void> {
  if (!deps.loyalty) return;
  const order = await deps.orders.getOrderDetail(tenantId, orderId);
  if (!order?.loyalty || order.loyalty.settled) return;
  // Sur place : les points ne sont acquis qu'une fois la commande remise (donc encaissée) — ADR 0010.
  if (order.paymentMethod === 'on_site' ? trigger !== 'completed' : trigger !== 'paid') return;
  const tenantRow = await deps.tenants.findById(tenantId);
  if (!tenantRow) return;
  const tenant = { id: tenantRow.id, splash360Id: tenantRow.splash360Id };
  const program = await deps.loyalty.getProgram(tenant);
  if (!program) return;
  // Cadeaux figés avec la commande (lot 28) ; nom du palier repris du programme s'il manque.
  const rewards = order.loyalty.rewards.map((r) => ({
    id: r.rewardId,
    name: r.name || (program.rewards.find((p) => p.id === r.rewardId)?.name ?? r.rewardId),
    costPoints: r.costPoints,
  }));
  const result = await deps.loyalty.settleOrder(tenant, {
    memberId: order.loyalty.memberId,
    orderId: order.id,
    orderNumber: order.number,
    earnPoints: pointsForAmount(cents(order.totals.totalCents), program),
    // YouFID calcule le gain sur le montant payé (frais compris, après cadeau) — ADR 0026.
    amountCents: order.totals.totalCents,
    rewards,
  });
  if (!result.ok) {
    // Commande déjà payée : on la sert, l'écart de points est signalé pour traitement manuel
    // (opérations « à vérifier » du back-office pour YouFID, lot 21).
    deps.log('Fidélité non réglée', { orderId, error: result.error });
    return;
  }
  await deps.payments.markLoyaltySettled(tenantId, orderId);
}
