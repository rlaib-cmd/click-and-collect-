import type { MenuDto, ProductDto, RestaurantDto } from '@splash360/contracts';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  homeMenuTargets,
  prefetchAll,
  runStartup,
  startupImageUrls,
  STARTUP_CAP_MS,
  STARTUP_MIN_MS,
  uniqueMenuIds,
  type StartupProgress,
  type StartupStep,
} from './preload';

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Étape qui dure `ms` (horloge simulée), puis réussit ou échoue. */
const step = (id: StartupStep['id'], ms: number, fail = false, weight = 1): StartupStep => ({
  id,
  weight,
  run: async () => {
    await wait(ms);
    if (fail) throw new Error('hors ligne');
  },
});

describe('chargement au lancement', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  const start = (steps: StartupStep[]) => {
    const seen: StartupProgress[] = [];
    let resolvedAt: number | null = null;
    const t0 = Date.now();
    const promise = runStartup({ steps, onProgress: (p) => seen.push(p) }).then((outcome) => {
      resolvedAt = Date.now() - t0;
      return outcome;
    });
    return { seen, promise, resolvedAt: () => resolvedAt };
  };

  it('ouvre dès que tout est prêt, après la durée minimale d’affichage', async () => {
    const run = start([step('menu', 300), step('loyalty', 200), step('photos', 400)]);
    await vi.advanceTimersByTimeAsync(899);
    expect(run.resolvedAt()).toBeNull();
    await vi.advanceTimersByTimeAsync(1);
    await expect(run.promise).resolves.toEqual({ timedOut: false, failed: [] });
    expect(run.resolvedAt()).toBe(900);
    expect(run.seen.at(-1)).toEqual({ step: 'done', progress: 1 });
  });

  it('reste affiché au moins la durée minimale si tout est déjà en cache', async () => {
    const run = start([step('menu', 0), step('photos', 0)]);
    await vi.advanceTimersByTimeAsync(STARTUP_MIN_MS);
    await run.promise;
    expect(run.resolvedAt()).toBe(STARTUP_MIN_MS);
  });

  it('ouvre l’application au plus tard après le plafond de 5 secondes', async () => {
    expect(STARTUP_CAP_MS).toBe(5000);
    const run = start([step('menu', 1000), step('photos', 60_000)]);
    await vi.advanceTimersByTimeAsync(STARTUP_CAP_MS);
    await expect(run.promise).resolves.toEqual({ timedOut: true, failed: [] });
    expect(run.resolvedAt()).toBe(STARTUP_CAP_MS);
    const count = run.seen.length;
    expect(run.seen.at(-1)).toEqual({ step: 'done', progress: 1 });
    // Les étapes encore en cours n'émettent plus rien une fois l'application ouverte.
    await vi.advanceTimersByTimeAsync(60_000);
    expect(run.seen).toHaveLength(count);
  });

  it('ne bloque jamais sur une erreur et poursuit les étapes suivantes', async () => {
    const photos = vi.fn(() => Promise.resolve());
    const run = start([
      step('menu', 100, true),
      {
        id: 'loyalty',
        weight: 1,
        run: () => {
          throw new Error('synchrone');
        },
      },
      { id: 'photos', weight: 1, run: photos },
    ]);
    await vi.advanceTimersByTimeAsync(STARTUP_MIN_MS);
    await expect(run.promise).resolves.toEqual({ timedOut: false, failed: ['menu', 'loyalty'] });
    expect(photos).toHaveBeenCalledOnce();
  });

  it('fait avancer la barre sans jamais reculer, étape par étape', async () => {
    const run = start([
      step('menu', 100, false, 2),
      {
        id: 'photos',
        weight: 2,
        run: async (report) => {
          report(0.5);
          report(0.2); // Une valeur plus basse ne fait pas reculer la barre.
          report(Number.NaN);
          await wait(50);
          report(2);
        },
      },
    ]);
    await vi.advanceTimersByTimeAsync(STARTUP_MIN_MS);
    await run.promise;
    const values = run.seen.map((p) => p.progress);
    for (let i = 1; i < values.length; i += 1)
      expect(values[i]).toBeGreaterThanOrEqual(values[i - 1] ?? 0);
    expect(values[0]).toBe(0);
    expect(values).toContain(0.5);
    expect(values).toContain(0.75);
    expect(values.every((v) => v >= 0 && v <= 1)).toBe(true);
    expect(run.seen.map((p) => p.step)).toEqual(expect.arrayContaining(['menu', 'photos', 'done']));
  });
});

describe('préchargement des photos', () => {
  it('lance tout en parallèle, compte les réussites et ignore les échecs', async () => {
    const reports: number[] = [];
    const prefetch = vi.fn((url: string) =>
      url === 'b' ? Promise.reject(new Error('404')) : Promise.resolve(url !== 'c'),
    );
    await expect(prefetchAll(['a', 'b', 'c', 'd'], prefetch, (f) => reports.push(f))).resolves.toBe(
      2,
    );
    expect(prefetch).toHaveBeenCalledTimes(4);
    expect(reports.at(-1)).toBe(1);
  });

  it('termine aussitôt sans photo', async () => {
    const report = vi.fn();
    await expect(prefetchAll([], () => Promise.resolve(true), report)).resolves.toBe(0);
    expect(report).toHaveBeenCalledWith(1);
  });
});

const restaurant = (id: string, status: 'active' | 'paused'): RestaurantDto => ({
  id,
  name: id,
  addressLine: '',
  postalCode: '',
  city: '',
  status,
  latitude: null,
  longitude: null,
});

describe('cartes lues par l’accueil', () => {
  const list = [restaurant('ferme', 'paused'), restaurant('ouvert', 'active')];

  it('sans panier : restaurant ouvert pour l’accueil, premier pour les cadeaux', () => {
    const targets = homeMenuTargets(list, null);
    expect(targets).toEqual({ home: 'ouvert', featured: 'ouvert', reward: 'ferme' });
    expect(uniqueMenuIds(targets)).toEqual(['ouvert', 'ferme']);
  });

  it('avec un panier : son restaurant pour l’accueil et les cadeaux', () => {
    expect(homeMenuTargets(list, 'ferme')).toEqual({
      home: 'ferme',
      featured: 'ouvert',
      reward: 'ferme',
    });
    // Restaurant du panier disparu : l'accueil revient au restaurant par défaut, comme l'écran.
    expect(homeMenuTargets(list, 'autre')).toEqual({
      home: 'ouvert',
      featured: 'ouvert',
      reward: 'autre',
    });
  });

  it('sans restaurant : aucune carte', () => {
    expect(uniqueMenuIds(homeMenuTargets([], null))).toEqual([]);
  });
});

describe('photos de l’accueil à précharger', () => {
  const product = (id: string, image: string | null, featured = false): ProductDto => ({
    id,
    name: id,
    description: null,
    priceCents: 590,
    imageUrl: image,
    available: true,
    allergens: [],
    optionGroups: [],
    featured,
    promo: null,
  });
  const menu = (categories: MenuDto['categories']): MenuDto => ({
    restaurantId: 'r',
    stale: false,
    fetchedAt: '2026-11-25T10:00:00.000Z',
    categories,
  });
  const home = menu([
    { id: 'burgers', name: 'Burgers', products: [product('smash', 'smash.png', true)] },
    { id: 'sides', name: 'Sides', products: [product('frites', null), product('wings', 'w.png')] },
    { id: 'drinks', name: 'Boissons', products: [product('cola', 'cola.png')] },
    { id: 'vide', name: 'Vide', products: [] },
  ]);

  it('logo, produit à la une, catégories, cadeaux puis mis en avant, sans doublon', () => {
    expect(
      startupImageUrls({
        logoUrl: 'logo.png',
        homeMenu: home,
        featuredMenu: home,
        rewardMenu: home,
        rewards: [
          { productIds: ['cola'], categoryIds: [] },
          { productIds: [], categoryIds: ['sides'] },
        ],
      }),
    ).toEqual(['logo.png', 'smash.png', 'w.png', 'cola.png']);
  });

  it('visuel d’accueil en tout premier, puis le logo (ADR 0035)', () => {
    const withHero = (heroImageUrl: string | null) =>
      startupImageUrls({
        heroImageUrl,
        logoUrl: 'logo.png',
        homeMenu: home,
        featuredMenu: undefined,
        rewardMenu: undefined,
        rewards: [],
      });
    expect(withHero('affiche.jpg')).toEqual([
      'affiche.jpg',
      'logo.png',
      'smash.png',
      'w.png',
      'cola.png',
    ]);
    expect(withHero(null)).toEqual(['logo.png', 'smash.png', 'w.png', 'cola.png']);
  });

  it('borne le nombre de photos et tolère une carte absente', () => {
    const big = menu(
      Array.from({ length: 30 }, (_, i) => ({
        id: `c${i}`,
        name: `C${i}`,
        products: [product(`p${i}`, `p${i}.png`)],
      })),
    );
    const urls = startupImageUrls({
      logoUrl: null,
      homeMenu: big,
      featuredMenu: undefined,
      rewardMenu: undefined,
      rewards: [{ productIds: ['p1'], categoryIds: [] }],
    });
    expect(urls).toHaveLength(20);
    expect(urls[0]).toBe('p0.png');
    expect(
      startupImageUrls({
        logoUrl: undefined,
        homeMenu: undefined,
        featuredMenu: undefined,
        rewardMenu: undefined,
        rewards: [],
      }),
    ).toEqual([]);
  });
});
