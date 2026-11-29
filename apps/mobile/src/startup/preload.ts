import type { LoyaltyRewardDto, MenuDto, RestaurantDto } from '@splash360/contracts';
import { rewardProducts } from '../loyalty/points';
import { categoryTiles, featuredProducts, homeRestaurant } from '../menu/featured';
import { homeHero } from '../menu/hero';

/**
 * Chargement au lancement : la carte, le club puis les photos de l'accueil sont préchargés pendant
 * un écran aux couleurs de l'enseigne, pour que l'accueil s'affiche complet. Module pur : horloge
 * et chargements sont injectés.
 */

/** Durée maximale de l'écran de chargement : passé ce délai, l'application s'ouvre quand même. */
export const STARTUP_CAP_MS = 5000;
/** Durée minimale d'affichage, pour éviter un simple éclair quand tout est déjà prêt. */
export const STARTUP_MIN_MS = 600;
/** Nombre maximal de photos préchargées. */
export const MAX_STARTUP_IMAGES = 20;
/** Vignettes de catégories visibles sans défiler sur l'accueil, préchargées en priorité. */
const FIRST_CATEGORIES = 6;

export type StartupStepId = 'menu' | 'loyalty' | 'photos';

export interface StartupStep {
  readonly id: StartupStepId;
  /** Part de la barre de progression occupée par l'étape. */
  readonly weight: number;
  /** `report(fraction)` : avancement interne de l'étape, entre 0 et 1. */
  readonly run: (report: (fraction: number) => void) => Promise<unknown>;
}

export interface StartupClock {
  readonly now: () => number;
  readonly sleep: (ms: number) => Promise<void>;
}

export interface StartupProgress {
  readonly step: StartupStepId | 'done';
  /** Entre 0 et 1, jamais décroissant. */
  readonly progress: number;
}

export interface StartupOutcome {
  /** Le plafond a été atteint avant la fin des étapes. */
  readonly timedOut: boolean;
  /** Étapes en échec (hors ligne, erreur serveur) : les écrans gèrent l'erreur comme d'habitude. */
  readonly failed: readonly StartupStepId[];
}

export const systemClock: StartupClock = {
  now: () => Date.now(),
  sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
};

const clamp01 = (n: number) => (Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : 0);

/**
 * Enchaîne les étapes dans l'ordre, sans jamais bloquer sur une erreur, et rend la main au plus
 * tard après `capMs` ; si tout est prêt plus tôt, après au moins `minMs`. La progression émise
 * est croissante et se termine à 1 (« done ») ; plus rien n'est émis ensuite.
 */
export async function runStartup(input: {
  readonly steps: readonly StartupStep[];
  readonly onProgress: (p: StartupProgress) => void;
  readonly clock?: StartupClock;
  readonly capMs?: number;
  readonly minMs?: number;
}): Promise<StartupOutcome> {
  const { steps, onProgress, clock = systemClock } = input;
  const capMs = input.capMs ?? STARTUP_CAP_MS;
  const minMs = Math.min(input.minMs ?? STARTUP_MIN_MS, capMs);
  const start = clock.now();
  const total = steps.reduce((sum, s) => sum + Math.max(0, s.weight), 0) || 1;
  const failed: StartupStepId[] = [];
  let finished = false;
  let last = 0;

  const emit = (step: StartupProgress['step'], value: number) => {
    if (finished) return;
    last = Math.max(last, clamp01(value));
    onProgress({ step, progress: last });
  };

  const work = (async () => {
    let done = 0;
    for (const s of steps) {
      const weight = Math.max(0, s.weight);
      emit(s.id, done / total);
      try {
        await s.run((fraction) => emit(s.id, (done + weight * clamp01(fraction)) / total));
      } catch {
        failed.push(s.id);
      }
      done += weight;
      emit(s.id, done / total);
    }
    return false;
  })();

  const timedOut = await Promise.race([work, clock.sleep(capMs).then(() => true)]);
  if (!timedOut) {
    const remaining = minMs - (clock.now() - start);
    if (remaining > 0) await clock.sleep(remaining);
  }
  emit('done', 1);
  finished = true;
  return { timedOut, failed: [...failed] };
}

/**
 * Précharge des photos en parallèle et rapporte la part terminée (réussie ou non). Ne rejette
 * jamais ; renvoie le nombre de photos préchargées.
 */
export async function prefetchAll(
  urls: readonly string[],
  prefetch: (url: string) => Promise<boolean>,
  report: (fraction: number) => void = () => undefined,
): Promise<number> {
  if (urls.length === 0) {
    report(1);
    return 0;
  }
  let settled = 0;
  let ok = 0;
  await Promise.all(
    urls.map(async (url) => {
      try {
        if (await prefetch(url)) ok += 1;
      } catch {
        // Photo introuvable ou hors ligne : l'écran l'affichera (ou son repli) comme aujourd'hui.
      }
      settled += 1;
      report(settled / urls.length);
    }),
  );
  return ok;
}

/** Restaurants dont l'accueil lit la carte, calculés comme le font ses écrans. */
export interface HomeMenuTargets {
  /** Carte de l'accueil (produit à la une, « La carte ») : restaurant du panier, sinon par défaut. */
  readonly home: string | null;
  /** « En ce moment » (`FeaturedProducts`) : restaurant par défaut de l'enseigne. */
  readonly featured: string | null;
  /** Photos des cadeaux (`useRewardCatalog`) : restaurant du panier, sinon le premier. */
  readonly reward: string | null;
}

export function homeMenuTargets(
  restaurants: readonly RestaurantDto[],
  cartRestaurantId: string | null,
): HomeMenuTargets {
  const fallback = homeRestaurant(restaurants);
  return {
    home: restaurants.find((r) => r.id === cartRestaurantId)?.id ?? fallback,
    featured: fallback,
    reward: cartRestaurantId ?? restaurants[0]?.id ?? null,
  };
}

/** Identifiants distincts des cartes à charger. */
export function uniqueMenuIds(targets: HomeMenuTargets): string[] {
  return [...new Set([targets.home, targets.featured, targets.reward])].filter(
    (id): id is string => id !== null && id.length > 0,
  );
}

/**
 * Photos que l'accueil montre en premier, par priorité : visuel d'accueil (ADR 0035), logo,
 * produit à la une (seulement sans visuel), premières catégories, cadeaux du club, produits mis en
 * avant, autres catégories ; sans doublon, bornées.
 */
export function startupImageUrls(input: {
  readonly heroImageUrl?: string | null;
  readonly logoUrl: string | null | undefined;
  readonly homeMenu: MenuDto | undefined;
  readonly featuredMenu: MenuDto | undefined;
  readonly rewardMenu: MenuDto | undefined;
  readonly rewards: readonly Pick<LoyaltyRewardDto, 'productIds' | 'categoryIds'>[];
  readonly max?: number;
}): string[] {
  const max = input.max ?? MAX_STARTUP_IMAGES;
  const categories = categoryTiles(input.homeMenu).map((c) => c.imageUrl);
  const rewardCategories = input.rewardMenu?.categories ?? [];
  const rewards = input.rewards.map(
    (r) => rewardProducts(r, rewardCategories).find((p) => p.imageUrl)?.imageUrl ?? null,
  );
  const featured = featuredProducts(input.featuredMenu).map((p) => p.imageUrl);
  const hero = homeHero(input.heroImageUrl, input.homeMenu);
  const ordered = [
    hero.kind === 'visual' ? hero.url : null,
    input.logoUrl,
    hero.kind === 'product' ? hero.product?.imageUrl : null,
    ...categories.slice(0, FIRST_CATEGORIES),
    ...rewards,
    ...featured,
    ...categories.slice(FIRST_CATEGORIES),
  ];
  const out: string[] = [];
  for (const url of ordered) {
    if (out.length >= max) break;
    if (url && !out.includes(url)) out.push(url);
  }
  return out;
}
