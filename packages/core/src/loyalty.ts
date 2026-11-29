import type { Totals } from './fees';
import { cents, type Cents } from './money';
import type { PricedLine } from './pricing';
import type { OrderStatus } from './status';

/** Programme de fidélité d'une enseigne (règles tenues par Splash360). */
export interface LoyaltyRules {
  /** Points gagnés par euro payé (entier ≥ 0). */
  readonly pointsPerEuro: number;
}

/**
 * Palier de cadeaux échangeable contre des points (lot 11) : le client choisit
 * un produit offert parmi ceux du palier (ex. 500 points : une boisson au choix).
 */
export interface LoyaltyReward {
  readonly id: string;
  readonly name: string;
  readonly costPoints: number;
  /** Produits au choix (identifiants de la carte Splash360). */
  readonly productIds: readonly string[];
  /**
   * Catégories entières de la carte (lot 16, ADR 0021) : tous leurs produits sont au choix
   * (ex. 500 points : toutes les boissons). Réglées par l'enseigne au back-office.
   */
  readonly categoryIds?: readonly string[];
}

/** Le produit fait-il partie du palier, par son identifiant ou par sa catégorie ? */
export function rewardIncludes(
  reward: Pick<LoyaltyReward, 'productIds' | 'categoryIds'>,
  productId: string,
  categoryId: string | null,
): boolean {
  if (reward.productIds.includes(productId)) return true;
  return categoryId !== null && (reward.categoryIds ?? []).includes(categoryId);
}

/**
 * Points gagnés pour un montant payé : arrondi à l'inférieur, jamais négatif.
 * 18,10 € à 10 points par euro = 181 points.
 */
export function pointsForAmount(paidCents: Cents, rules: LoyaltyRules): number {
  if (!Number.isSafeInteger(rules.pointsPerEuro) || rules.pointsPerEuro < 0) {
    throw new RangeError(`Règle de points invalide : ${rules.pointsPerEuro}`);
  }
  if (paidCents <= 0) return 0;
  return Math.floor((paidCents * rules.pointsPerEuro) / 100);
}

/** Cadeau choisi par le client : un palier et le produit offert pris dans ce palier. */
export interface RewardChoice {
  readonly reward: LoyaltyReward;
  /** Produit choisi dans le palier. */
  readonly productId: string;
  /** Catégorie de ce produit sur la carte (palier par catégories, lot 16). */
  readonly productCategoryId?: string | null;
}

/** Cadeau appliqué : article offert et points dépensés (lot 28). */
export interface AppliedReward {
  readonly rewardId: string;
  readonly name: string;
  readonly productId: string;
  readonly costPoints: number;
  /** Remise de ce cadeau : prix de base d'une unité du produit (sans ses options). */
  readonly discountCents: Cents;
  /** Ligne du panier qui porte l'article offert. */
  readonly line: number;
}

export type RewardResult =
  | {
      readonly ok: true;
      readonly totals: Totals;
      readonly discountCents: Cents;
      readonly applied: readonly AppliedReward[];
      /** Points dépensés : somme des paliers choisis. */
      readonly costPoints: number;
    }
  | {
      readonly ok: false;
      readonly error:
        'reward_product_missing' | 'reward_product_not_eligible' | 'insufficient_points';
      /** Produit en cause (cadeau non éligible ou absent du panier). */
      readonly productId?: string;
    };

/** Plus petit montant encaissable par carte (Stripe, en euros). */
export const MIN_CHARGE_CENTS = cents(50);

/**
 * Applique les cadeaux « produit offert » choisis (lot 28, ADR 0036). Plusieurs cadeaux, de
 * paliers différents ou du même palier, peuvent s'additionner :
 * - chaque cadeau offre une unité d'un produit du panier qui fait partie de son palier
 *   (deux cadeaux sur le même produit demandent deux unités au panier) ;
 * - la somme des points des paliers ne dépasse pas le solde disponible ;
 * - chaque cadeau déduit le prix de base d'une unité (sans ses options) ; la remise ne dépasse
 *   jamais le total, et une commande entièrement offerte (0 €) est permise.
 */
export function applyRewards(input: {
  readonly totals: Totals;
  readonly lines: readonly PricedLine[];
  readonly choices: readonly RewardChoice[];
  readonly balance: number;
}): RewardResult {
  const { totals, lines, choices, balance } = input;
  if (choices.length === 0)
    return { ok: true, totals, discountCents: cents(0), applied: [], costPoints: 0 };
  for (const c of choices) {
    if (!rewardIncludes(c.reward, c.productId, c.productCategoryId ?? null))
      return { ok: false, error: 'reward_product_not_eligible', productId: c.productId };
  }
  const costPoints = choices.reduce((sum, c) => sum + c.reward.costPoints, 0);
  if (balance < costPoints) return { ok: false, error: 'insufficient_points' };
  // Unités encore libres par ligne : chaque cadeau en prend une, dans l'ordre du panier.
  const free = lines.map((l) => Math.max(0, l.quantity));
  const before = totals.subtotalCents + totals.deliveryFeeCents + totals.serviceFeeCents;
  let left = before;
  const applied: AppliedReward[] = [];
  for (const c of choices) {
    const line = lines.findIndex((l, i) => l.productId === c.productId && (free[i] ?? 0) > 0);
    const priced = lines[line];
    if (line < 0 || !priced)
      return { ok: false, error: 'reward_product_missing', productId: c.productId };
    free[line] = (free[line] ?? 0) - 1;
    const discountCents = cents(Math.max(0, Math.min(priced.basePriceCents, left)));
    left -= discountCents;
    applied.push({
      rewardId: c.reward.id,
      name: c.reward.name,
      productId: c.productId,
      costPoints: c.reward.costPoints,
      discountCents,
      line,
    });
  }
  const discountCents = cents(before - left);
  return {
    ok: true,
    discountCents,
    applied,
    costPoints,
    totals: { ...totals, discountCents, totalCents: cents(left) },
  };
}

/** Unités offertes par ligne du panier, pour que les promotions de catalogue les laissent. */
export function rewardUnitsByLine(
  applied: readonly Pick<AppliedReward, 'line'>[],
): { readonly line: number; readonly units: number }[] {
  const byLine = new Map<number, number>();
  for (const a of applied) byLine.set(a.line, (byLine.get(a.line) ?? 0) + 1);
  return [...byLine].map(([line, units]) => ({ line, units }));
}

/** Commande avec récompense dont les points n'ont pas encore été débités chez Splash360. */
export interface RewardHold {
  readonly status: OrderStatus;
  readonly points: number;
  readonly createdAt: Date;
}

/** Une commande en attente de paiement garde ses points réservés le temps de payer. */
export const PENDING_PAYMENT_HOLD_MS = 30 * 60 * 1000;

/** Statuts d'une commande encore en cours, dont la récompense réserve les points. */
const HOLDING: readonly OrderStatus[] = [
  'paid',
  'confirmed',
  'accepted',
  'preparing',
  'ready',
  'out_for_delivery',
];

/**
 * Points réservés par les commandes en cours (ADR 0013). Les points d'un cadeau ne sont débités
 * qu'à la validation (paiement en ligne, ou retrait pour le paiement sur place), mais ils ne
 * peuvent pas resservir entre-temps. Une commande terminée, annulée, remboursée ou en échec de
 * paiement ne réserve plus rien ; une commande impayée, seulement pendant `PENDING_PAYMENT_HOLD_MS`.
 */
export function reservedRewardPoints(holds: readonly RewardHold[], now: Date): number {
  return holds.reduce((sum, h) => {
    const holding =
      HOLDING.includes(h.status) ||
      (h.status === 'pending_payment' &&
        now.getTime() - h.createdAt.getTime() < PENDING_PAYMENT_HOLD_MS);
    return holding ? sum + Math.max(0, h.points) : sum;
  }, 0);
}

/** Points utilisables pour une nouvelle récompense : solde moins les réservations. */
export function availablePoints(balance: number, reserved: number): number {
  return Math.max(0, balance - reserved);
}

/** Prochain palier à débloquer : le moins cher au-dessus du solde disponible (null si tout est débloqué). */
export function nextReward<T extends Pick<LoyaltyReward, 'costPoints'>>(
  rewards: readonly T[],
  available: number,
): { readonly reward: T; readonly missingPoints: number } | null {
  const next = [...rewards]
    .filter((r) => r.costPoints > available)
    .sort((a, b) => a.costPoints - b.costPoints)[0];
  return next ? { reward: next, missingPoints: next.costPoints - available } : null;
}
