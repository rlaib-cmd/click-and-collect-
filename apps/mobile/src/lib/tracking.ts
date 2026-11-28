import type { OrderTracking } from '@splash360/contracts';
import { messages } from '@splash360/i18n';

/** Étapes du suivi affichées au client, dans l'ordre. */
export type TrackingStepKey =
  'sent' | 'accepted' | 'preparing' | 'ready' | 'out_for_delivery' | 'completed';

export interface TrackingStep {
  readonly key: TrackingStepKey;
  readonly label: string;
  /** done : franchie ; current : en cours ; todo : à venir. */
  readonly state: 'done' | 'current' | 'todo';
  /** Heure de passage à l'étape (historique du serveur), si connue. */
  readonly at: string | null;
}

export interface TrackingView {
  readonly steps: readonly TrackingStep[];
  /** Commande annulée ou remboursée : les étapes franchies restent affichées. */
  readonly cancelled: boolean;
  /** Paiement en attente ou refusé : pas encore envoyée au restaurant. */
  readonly awaitingPayment: boolean;
}

const FLOW: Record<OrderTracking['mode'], readonly TrackingStepKey[]> = {
  pickup: ['sent', 'accepted', 'preparing', 'ready', 'completed'],
  delivery: ['sent', 'accepted', 'preparing', 'ready', 'out_for_delivery', 'completed'],
};

/** Statut du serveur (packages/core/src/status.ts) → étape du suivi ; null hors parcours. */
function stepOf(status: string): TrackingStepKey | null {
  switch (status) {
    case 'paid':
    case 'confirmed':
      return 'sent';
    case 'accepted':
    case 'preparing':
    case 'ready':
    case 'out_for_delivery':
    case 'completed':
      return status;
    default:
      return null;
  }
}

/** Libellé d'une étape : « Prête à retirer » et « Récupérée » à emporter, « Livrée » en livraison. */
export function stepLabel(key: TrackingStepKey, mode: OrderTracking['mode']): string {
  const t = messages.order.timeline;
  if (key === 'ready') return mode === 'delivery' ? t.readyDelivery : t.ready;
  if (key === 'completed') return mode === 'delivery' ? t.completedDelivery : t.completed;
  return t[key];
}

/**
 * Frise du suivi : étapes du mode, franchies jusqu'au statut actuel (la caisse peut en sauter),
 * heure de chaque étape d'après l'historique.
 */
export function trackingView(
  order: Pick<OrderTracking, 'mode' | 'status' | 'history'>,
): TrackingView {
  const flow = FLOW[order.mode];
  const at = new Map<TrackingStepKey, string>();
  for (const h of order.history) {
    const key = stepOf(h.status);
    if (key && !at.has(key)) at.set(key, h.at);
  }
  const cancelled = order.status === 'cancelled' || order.status === 'refunded';
  const awaitingPayment = order.status === 'pending_payment' || order.status === 'payment_failed';
  const statusStep = stepOf(order.status);
  // Annulée : dernière étape atteinte d'après l'historique.
  const reached = cancelled
    ? Math.max(-1, ...[...at.keys()].map((k) => flow.indexOf(k)))
    : statusStep
      ? flow.indexOf(statusStep)
      : -1;
  const finished = order.status === 'completed';
  return {
    cancelled,
    awaitingPayment,
    steps: flow.map((key, i) => ({
      key,
      label: stepLabel(key, order.mode),
      state:
        i < reached || (finished && i === reached) || (cancelled && i <= reached)
          ? 'done'
          : i === reached
            ? 'current'
            : 'todo',
      at: i <= reached ? (at.get(key) ?? null) : null,
    })),
  };
}

/** Libellé court du statut pour le ticket : celui de l'étape en cours, sinon le statut. */
export function statusLabel(order: Pick<OrderTracking, 'mode' | 'status'>): string {
  const step = stepOf(order.status);
  return step ? stepLabel(step, order.mode) : messages.order.status[order.status];
}
