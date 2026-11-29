import { messages } from '@splash360/i18n';

/** Refus du serveur, tel que l'application le reçoit (`ApiRequestError`). */
export interface Refusal {
  readonly code: string;
  readonly issues: readonly { readonly code: string }[];
}

/** Problèmes de cadeau qui font retirer les cadeaux choisis puis recalculer (lot 28). */
const REWARD_ISSUES: readonly string[] = [
  'insufficient_points',
  'reward_product_missing',
  'reward_product_not_eligible',
  'unknown_reward',
];

/** Texte d'un problème précis du panier ; un code inconnu donne le message général. */
export function issueText(code: string): string {
  return (messages.checkout.issue as Record<string, string>)[code] ?? messages.checkout.issue.other;
}

/** Cadeau refusé par le serveur (points, produit retiré) : code du premier problème. */
export function rewardRefusal(error: Refusal | null): string | undefined {
  return error?.issues.find((i) => REWARD_ISSUES.includes(i.code))?.code;
}

/** Code promo refusé par le serveur (au devis ou à la commande) : code du premier problème. */
export function promoRefusal(error: Refusal | null): string | undefined {
  return error?.issues.find((i) => i.code.startsWith('promo_'))?.code;
}

/** Message d'un refus de commande : créneau complet, problème précis du panier, ou réseau. */
export function placeErrorText(error: Refusal): string {
  if (error.code === 'slot_full') return messages.checkout.slotFull;
  const texts = messages.checkout.issue as Record<string, string>;
  const known = error.issues.map((i) => texts[i.code]).find((x): x is string => Boolean(x));
  if (known) return known;
  return error.code === 'order_invalid'
    ? messages.checkout.issue.other
    : messages.tenant.networkError;
}
