import type { MenuCache } from '@splash360/api-menu';
import type { AddressDto, OrderIssue, QuoteRequest } from '@splash360/contracts';
import type { LoyaltyTenant } from '@splash360/api-loyalty';
import {
  applyCatalogRules,
  applyCatalogToTotals,
  applyPromo,
  applyRewards,
  rewardUnitsByLine,
  type AppliedReward,
  type RewardChoice,
  type LoyaltyReward,
  EMPTY_CATALOG_RESULT,
  normalizePromoCode,
  asapAvailability,
  availablePoints,
  reservedRewardPoints,
  pointsForAmount,
  rewardIncludes,
  bookableDates,
  checkRequestedTime,
  computeTotals,
  findDeliveryZone,
  fromLocal,
  menuForMode,
  priceCart,
  slotsForDate,
  type CatalogResult,
  type DeliveryZone,
  type PricedLine,
  type ScheduleSettings,
  type Slot,
  type Totals,
} from '@splash360/core';
import type { OrderingConfig, OrderingStore, Restaurant } from '@splash360/db';
import { authenticateMember, type LoyaltyDeps } from '../loyalty/service';

export interface OrderingDeps extends LoyaltyDeps {
  readonly ordering: OrderingStore;
  /** Produits et catégories masqués au back-office : absents de la commande en ligne. */
  readonly hiddenItems?: (
    tenantId: string,
    restaurantId: string,
  ) => Promise<{ products: Set<string>; categories: Set<string> }>;
  readonly menus: MenuCache;
  readonly now: () => Date;
}

/** Délai effectif : la livraison ajoute son temps de trajet à la préparation. */
function scheduleFor(config: OrderingConfig, mode: 'pickup' | 'delivery'): ScheduleSettings {
  return mode === 'delivery'
    ? { ...config.schedule, prepMinutes: config.schedule.prepMinutes + config.deliveryMinutes }
    : config.schedule;
}

function dayBounds(schedule: ScheduleSettings, date: string): [Date, Date] {
  return [fromLocal(date, 0, schedule.timezone), fromLocal(date, 24 * 60 - 1, schedule.timezone)];
}

/** Le restaurant peut encaisser en ligne : Stripe configuré et compte du restaurant autorisé. */
export function onlinePaymentAvailable(
  restaurant: Restaurant,
  gatewayConfigured: boolean,
): boolean {
  return (
    gatewayConfigured && restaurant.stripeAccountId !== null && restaurant.stripeChargesEnabled
  );
}

export function availability(
  restaurant: Restaurant,
  config: OrderingConfig,
  now: Date,
  gatewayConfigured = true,
) {
  const s = config.schedule;
  return {
    modes: { pickup: config.pickupEnabled, delivery: config.deliveryEnabled },
    paused: restaurant.status === 'paused',
    asap: asapAvailability(s, now),
    dates: bookableDates(s, now),
    timezone: s.timezone,
    delivery: config.deliveryEnabled
      ? {
          minimumCents: config.fees.deliveryMinimumCents,
          freeThresholdCents: config.fees.freeDeliveryThresholdCents,
        }
      : null,
    serviceFeeCents: config.fees.serviceFeeCents,
    payment: {
      online: onlinePaymentAvailable(restaurant, gatewayConfigured),
      onSite: config.payOnSiteEnabled === true,
    },
  };
}

export async function slotsFor(
  deps: OrderingDeps,
  restaurant: Restaurant,
  config: OrderingConfig,
  mode: 'pickup' | 'delivery',
  date: string,
): Promise<Slot[]> {
  const schedule = scheduleFor(config, mode);
  const [from, to] = dayBounds(schedule, date);
  const load = await deps.ordering.slotLoad(restaurant.id, from, to);
  return slotsForDate(schedule, date, deps.now(), load);
}

export function deliveryZoneFor(
  restaurant: Restaurant,
  config: OrderingConfig,
  address: AddressDto,
): DeliveryZone | null {
  const location =
    address.latitude !== null && address.longitude !== null
      ? { latitude: address.latitude, longitude: address.longitude }
      : null;
  const origin =
    restaurant.latitude !== null && restaurant.longitude !== null
      ? { latitude: restaurant.latitude, longitude: restaurant.longitude }
      : null;
  return findDeliveryZone({ postalCode: address.postalCode, location }, origin, config.zones);
}

export type QuoteResult =
  | {
      readonly ok: true;
      readonly lines: readonly PricedLine[];
      readonly totals: Totals;
      readonly at: string;
      readonly slot: string | null;
      readonly zoneId: string | null;
      /** Membre du club : points à gagner et récompense appliquée. */
      readonly loyalty: {
        readonly memberId: string;
        /** Solde lu chez le fournisseur de fidélité (recontrôle des réservations sous verrou). */
        readonly balance: number;
        readonly pointsEarned: number;
        /** Cadeaux appliqués (lot 28) : un article offert chacun, dans l'ordre du choix. */
        readonly rewards: readonly AppliedReward[];
        /** Points dépensés : somme des paliers choisis (0 sans cadeau). */
        readonly rewardPoints: number;
      } | null;
      /** Code promo appliqué (lot 11, ADR 0015). */
      readonly promo: { readonly id: string; readonly code: string } | null;
      /** Promotions de catalogue de la caisse appliquées (lot 24, ADR 0030). */
      readonly catalog: CatalogResult;
    }
  | { readonly ok: false; readonly issues: readonly OrderIssue[] };

/**
 * Recontrôle complet côté serveur (section 4, « Avant paiement ») :
 * disponibilité, options, prix, créneau, zone, minimum. Tous les problèmes sont renvoyés d'un coup.
 */
export async function quote(
  deps: OrderingDeps,
  restaurant: Restaurant,
  config: OrderingConfig,
  request: QuoteRequest,
  tenant?: LoyaltyTenant,
  /** Commande en cours de création : sa propre réservation de points ne compte pas (rejeu). */
  idempotencyKey: string | null = null,
): Promise<QuoteResult> {
  const issues: OrderIssue[] = [];

  if (restaurant.status !== 'active') issues.push({ code: 'restaurant_paused' });
  const modeEnabled = request.mode === 'pickup' ? config.pickupEnabled : config.deliveryEnabled;
  if (!modeEnabled) issues.push({ code: 'mode_unavailable' });

  const { menu: full } = await deps.menus.get({
    restaurantId: restaurant.id,
    splash360RestaurantId: restaurant.splash360Id,
    live: restaurant.splash360Live,
  });
  // Produits et catégories masqués au back-office : non commandables.
  const hidden = await deps.hiddenItems?.(restaurant.tenantId, restaurant.id);
  const menu = hidden
    ? {
        ...full,
        products: full.products.filter(
          (p) => !hidden.products.has(p.id) && !hidden.categories.has(p.categoryId),
        ),
      }
    : full;
  // Prix du mode choisi : à emporter ou livraison (prixArray_c, réponse de Splash360 du 26/11).
  const priced = priceCart(
    menuForMode(menu, request.mode),
    request.lines.map((l) => ({
      productId: l.productId,
      quantity: l.quantity,
      optionIds: l.optionIds,
      note: l.note ?? undefined,
    })),
  );
  if (!priced.ok) {
    for (const e of priced.errors) {
      issues.push({
        code: e.code,
        ...(e.line !== undefined ? { line: e.line } : {}),
        ...(e.productId !== undefined ? { productId: e.productId } : {}),
        ...(e.groupId !== undefined ? { groupId: e.groupId } : {}),
        ...(e.optionId !== undefined ? { optionId: e.optionId } : {}),
      });
    }
  }

  let zone: DeliveryZone | null = null;
  if (request.mode === 'delivery' && modeEnabled) {
    if (!request.address) issues.push({ code: 'address_required' });
    else {
      zone = deliveryZoneFor(restaurant, config, request.address);
      if (!zone) issues.push({ code: 'out_of_delivery_zone' });
    }
  }

  let totals: Totals | null = null;
  if (priced.ok && (request.mode === 'pickup' || zone)) {
    const result = computeTotals({
      mode: request.mode,
      subtotalCents: priced.subtotalCents,
      settings: config.fees,
      zoneFeeCents: zone?.feeCents,
    });
    if (result.ok) totals = result.totals;
    else issues.push({ code: 'below_delivery_minimum', missingCents: result.missingCents });
  }

  const schedule = scheduleFor(config, request.mode);
  const now = deps.now();
  let load = {};
  if (request.requestedTime.kind === 'scheduled') {
    const at = new Date(request.requestedTime.at);
    if (!Number.isNaN(at.getTime())) load = await deps.ordering.slotLoad(restaurant.id, at, at);
  }
  const time = checkRequestedTime(schedule, request.requestedTime, now, load);
  if (!time.ok) issues.push({ code: time.error });

  // Fidélité : membre reconnu par son jeton, récompense recontrôlée (solde lu chez Splash360).
  let loyalty: Extract<QuoteResult, { ok: true }>['loyalty'] = null;
  let loyaltyProgram: { readonly pointsPerEuro: number } | null = null;
  if (request.loyalty && tenant && deps.loyalty) {
    const memberId = await authenticateMember(deps, tenant.id, request.loyalty.memberToken);
    const [program, member] = await Promise.all([
      deps.loyalty.getProgram(tenant),
      memberId ? deps.loyalty.getMember(tenant, memberId) : Promise.resolve(null),
    ]);
    if (!program || !member) {
      issues.push({ code: 'loyalty_session_invalid' });
    } else {
      loyaltyProgram = program;
      let rewards: readonly AppliedReward[] = [];
      let rewardPoints = 0;
      const categoryOf = (id: string) => menu.products.find((p) => p.id === id)?.categoryId ?? null;
      const requested = requestedRewards(request, program.rewards, categoryOf);
      if (requested.unknown) issues.push({ code: 'unknown_reward' });
      else if (requested.choices.length > 0 && totals && priced.ok) {
        // Les points des cadeaux déjà choisis dans une commande en cours sont réservés (ADR 0013).
        const holds = await deps.ordering.rewardHolds(tenant.id, member.id, idempotencyKey);
        const applied = applyRewards({
          totals,
          lines: priced.lines,
          choices: requested.choices,
          balance: availablePoints(member.points, reservedRewardPoints(holds, now)),
        });
        if (applied.ok) {
          totals = applied.totals;
          rewards = applied.applied;
          rewardPoints = applied.costPoints;
        } else
          issues.push({
            code: applied.error,
            ...(applied.productId !== undefined ? { productId: applied.productId } : {}),
          });
      }
      // Code promo et cadeaux ne se cumulent pas (lot 28, ADR 0036).
      if (requested.choices.length > 0 && request.promoCode)
        issues.push({ code: 'promo_not_with_rewards' });
      // Points gagnés : calculés à la fin, sur le montant payé (promotions et code compris).
      loyalty = {
        memberId: member.id,
        balance: member.points,
        pointsEarned: 0,
        rewards,
        rewardPoints,
      };
    }
  } else if (request.loyalty && !deps.loyalty) {
    issues.push({ code: 'loyalty_session_invalid' });
  }

  // Promotions de catalogue de la caisse (lot 24, ADR 0030), comme en caisse : après le cadeau
  // fidélité (remise existante, prioritaire sur l'article offert), avant le code promo. Le code
  // du client est une remise sur la commande déjà présente : aucune remise commande de règle.
  let catalog: CatalogResult = EMPTY_CATALOG_RESULT;
  if (totals && priced.ok) {
    catalog = applyCatalogRules({
      lines: priced.lines,
      rules: menu.catalogRules,
      mode: request.mode,
      now,
      reservedUnits: rewardUnitsByLine(loyalty?.rewards ?? []),
      alreadyDiscountedCents: totals.discountCents,
      orderDiscountTaken: Boolean(request.promoCode),
    });
    const applied = applyCatalogToTotals(totals, catalog);
    if (applied.ok) totals = applied.totals;
    else issues.push({ code: applied.error });
  }

  // Code promo (ADR 0015) : après les promotions de catalogue ; jamais avec des cadeaux (lot 28).
  let promo: { id: string; code: string } | null = null;
  if (request.promoCode && tenant && totals && !loyalty?.rewards.length) {
    const code = normalizePromoCode(request.promoCode);
    const found = code ? await deps.ordering.findPromo(tenant.id, code) : null;
    const alreadyUsed =
      found && loyalty ? await deps.ordering.promoUsedByMember(found.id, loyalty.memberId) : false;
    const applied = applyPromo({
      totals,
      promo: found,
      now,
      uses: found?.uses ?? 0,
      alreadyUsed,
    });
    if (applied.ok && found) {
      totals = applied.totals;
      promo = { id: found.id, code: found.code };
    } else if (!applied.ok) issues.push({ code: applied.error });
  }

  // Les points se gagnent sur le montant payé.
  if (loyalty && loyaltyProgram && totals) {
    loyalty = { ...loyalty, pointsEarned: pointsForAmount(totals.totalCents, loyaltyProgram) };
  }

  if (issues.length > 0 || !priced.ok || !totals || !time.ok) {
    return { ok: false, issues };
  }
  return {
    ok: true,
    lines: priced.lines,
    totals,
    at: time.at,
    slot: time.slot,
    zoneId: zone?.id ?? null,
    loyalty,
    promo,
    catalog,
  };
}

/**
 * Cadeaux demandés : la liste `rewards` (lot 28) ou, pour les versions d'avant, le cadeau unique
 * (`rewardId` et `rewardProductId`, sinon le premier produit éligible du panier).
 */
function requestedRewards(
  request: QuoteRequest,
  tiers: readonly LoyaltyReward[],
  categoryOf: (productId: string) => string | null,
): { readonly unknown: boolean; readonly choices: readonly RewardChoice[] } {
  const loyalty = request.loyalty;
  if (!loyalty) return { unknown: false, choices: [] };
  const asked: { rewardId: string; productId: string | null }[] =
    loyalty.rewards ??
    (loyalty.rewardId
      ? [{ rewardId: loyalty.rewardId, productId: loyalty.rewardProductId ?? null }]
      : []);
  const choices: RewardChoice[] = [];
  for (const a of asked) {
    const reward = tiers.find((r) => r.id === a.rewardId);
    if (!reward) return { unknown: true, choices: [] };
    const productId =
      a.productId ??
      request.lines.find((l) => rewardIncludes(reward, l.productId, categoryOf(l.productId)))
        ?.productId ??
      reward.productIds[0] ??
      '';
    choices.push({ reward, productId, productCategoryId: categoryOf(productId) });
  }
  return { unknown: false, choices };
}
