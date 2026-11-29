import { createMenuCache } from '@splash360/api-menu';
import { adminMenuSchema, menuSchema, type MenuDto } from '@splash360/contracts';
import { cents, type Menu } from '@splash360/core';
import type { MenuPhotoMirror, MenuPhotoMirrorRecord, MenuPhotoMirrorStore } from '@splash360/db';
import { describe, expect, it } from 'vitest';
import { createMemoryAssetStorage } from '../admin/logo';
import { BELLA_ID, BELLA_RESTO, sessionToken, testSetup } from '../test-fixtures';
import { createMenuPhotos, type MenuPhotosDeps } from './mirror';
import { sourceUrlHash } from './photo-url';

const SUPABASE = 'https://ref.supabase.co';
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4]);
const photo = (n: number) =>
  `https://storage.googleapis.com/download/storage/v1/b/youtill-medias-storage/o/organizations%2Fp${n}.png?alt=media`;
const rendered = (url: string, ext = 'png') =>
  `${SUPABASE}/storage/v1/render/image/public/menu-photos/${sourceUrlHash(url)}.${ext}?width=480&quality=70&resize=contain`;

/** Suivi des copies en mémoire, mêmes règles que la table (clé enseigne + empreinte). */
function memoryStore() {
  const rows = new Map<string, MenuPhotoMirrorRecord & { updatedAt: Date }>();
  let reads = 0;
  const store: MenuPhotoMirrorStore = {
    listForTenant(tenantId) {
      reads += 1;
      return Promise.resolve(
        [...rows.values()]
          .filter((r) => r.tenantId === tenantId)
          .map((r): MenuPhotoMirror =>
            r.status === 'ready'
              ? {
                  sourceUrlHash: r.sourceUrlHash,
                  status: 'ready',
                  objectPath: r.objectPath,
                  updatedAt: r.updatedAt,
                }
              : {
                  sourceUrlHash: r.sourceUrlHash,
                  status: 'failed',
                  objectPath: null,
                  updatedAt: r.updatedAt,
                },
          ),
      );
    },
    findReady(hash) {
      const r = [...rows.values()].find((x) => x.sourceUrlHash === hash && x.status === 'ready');
      return Promise.resolve(
        r && r.status === 'ready' ? { objectPath: r.objectPath, bytes: r.bytes } : null,
      );
    },
    record(input) {
      rows.set(`${input.tenantId}:${input.sourceUrlHash}`, { ...input, updatedAt: new Date() });
      return Promise.resolve();
    },
  };
  return { store, rows, reads: () => reads };
}

/** Téléchargements simulés (aucun réseau) : réponse par adresse, compte des appels en parallèle. */
function fakeFetch(respond: (url: string) => Response | Promise<Response>) {
  const calls: string[] = [];
  let active = 0;
  let maxActive = 0;
  const impl = async (input: string | URL | Request, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    calls.push(url);
    expect(init?.redirect).toBe('error');
    active += 1;
    maxActive = Math.max(maxActive, active);
    await new Promise((r) => setTimeout(r, 2));
    try {
      return await respond(url);
    } finally {
      active -= 1;
    }
  };
  return { fetch: impl as typeof fetch, calls, maxActive: () => maxActive };
}

const png = () => new Response(PNG, { headers: { 'content-type': 'image/png' } });

function dtoWith(urls: readonly (string | null)[]): MenuDto {
  return {
    restaurantId: BELLA_RESTO,
    stale: false,
    fetchedAt: '2026-11-29T10:00:00.000Z',
    categories: [
      {
        id: 'c',
        name: 'C',
        products: urls.map((imageUrl, i) => ({
          id: `p${i}`,
          name: `P${i}`,
          description: null,
          priceCents: 100,
          imageUrl,
          available: true,
          allergens: [],
          optionGroups: [],
          featured: false,
          promo: null,
        })),
      },
    ],
  };
}
const images = (dto: MenuDto) => dto.categories.flatMap((c) => c.products.map((p) => p.imageUrl));

function setup(
  respond: (url: string) => Response | Promise<Response> = png,
  extra: Partial<MenuPhotosDeps> = {},
) {
  const mem = memoryStore();
  const files = createMemoryAssetStorage(`${SUPABASE}/storage/v1/object/public/menu-photos`);
  const net = fakeFetch(respond);
  const tasks: string[] = [];
  const logs: string[] = [];
  let t = new Date('2026-11-29T10:00:00Z').getTime();
  const photos = createMenuPhotos({
    store: mem.store,
    storage: files.storage,
    supabaseUrl: SUPABASE,
    fetch: net.fetch,
    background: (name, task) => {
      tasks.push(name);
      void task.catch(() => undefined);
    },
    log: (m, d) => logs.push(`${m} ${JSON.stringify(d)}`),
    now: () => new Date(t),
    ...extra,
  });
  return {
    photos,
    mem,
    files: files.files,
    net,
    tasks,
    logs,
    advance: (ms: number) => {
      t += ms;
    },
  };
}

describe('photos de la carte copiées (ADR 0034)', () => {
  it('sert d’abord l’adresse d’origine, copie en tâche de fond, puis sert l’adresse allégée', async () => {
    const s = setup();
    const dto = dtoWith([photo(1), photo(2), null, 'https://bills-burger.fr/img/a.png']);
    const first = await s.photos.rewrite(BELLA_ID, dto);
    // Jamais d'attente : la carte part tout de suite avec les adresses d'origine.
    expect(images(first)).toEqual(images(dto));
    expect(s.tasks).toEqual(['photos de la carte']);
    await s.photos.idle();

    // Seules les sources admises sont téléchargées, chacune une fois, rangées par empreinte.
    expect(s.net.calls).toEqual([photo(1), photo(2)]);
    expect([...s.files.keys()].sort()).toEqual(
      [`${sourceUrlHash(photo(1))}.png`, `${sourceUrlHash(photo(2))}.png`].sort(),
    );
    expect(s.files.get(`${sourceUrlHash(photo(1))}.png`)?.contentType).toBe('image/png');

    const second = await s.photos.rewrite(BELLA_ID, dto);
    expect(images(second)).toEqual([
      rendered(photo(1)),
      rendered(photo(2)),
      null,
      'https://bills-burger.fr/img/a.png',
    ]);
    // Le reste de la carte est inchangé (même contrat).
    expect(menuSchema.parse(second)).toEqual(second);
    expect(s.tasks).toHaveLength(1);
  });

  it('ne programme pas deux fois la même photo, même sous plusieurs lectures simultanées', async () => {
    const s = setup();
    const dto = dtoWith([photo(1), photo(1)]);
    await Promise.all([s.photos.rewrite(BELLA_ID, dto), s.photos.rewrite(BELLA_ID, dto)]);
    await s.photos.idle();
    expect(s.net.calls).toEqual([photo(1)]);
  });

  it('copie au plus 4 photos à la fois', async () => {
    const s = setup();
    await s.photos.rewrite(BELLA_ID, dtoWith(Array.from({ length: 12 }, (_, i) => photo(i))));
    await s.photos.idle();
    expect(s.net.calls).toHaveLength(12);
    expect(s.net.maxActive()).toBe(4);
    expect(s.mem.rows.size).toBe(12);
  });

  it('réutilise la copie d’une autre enseigne sans nouveau téléchargement', async () => {
    const s = setup();
    await s.photos.rewrite(BELLA_ID, dtoWith([photo(1)]));
    await s.photos.idle();
    const OTHER = '00000000-0000-4000-8000-000000000002';
    await s.photos.rewrite(OTHER, dtoWith([photo(1)]));
    await s.photos.idle();
    expect(s.net.calls).toEqual([photo(1)]);
    expect(images(await s.photos.rewrite(OTHER, dtoWith([photo(1)])))).toEqual([
      rendered(photo(1)),
    ]);
  });

  it.each([
    ['réponse en erreur', () => new Response('non', { status: 404 }), 'http_404'],
    [
      'pas une image',
      () => new Response('<html>', { headers: { 'content-type': 'text/html' } }),
      'not_an_image',
    ],
    [
      'format réel non admis (SVG annoncé comme image)',
      () => new Response('<svg/>', { headers: { 'content-type': 'image/svg+xml' } }),
      'unsupported_format',
    ],
    [
      'trop lourde (annoncée)',
      () =>
        new Response(PNG, {
          headers: { 'content-type': 'image/png', 'content-length': '6000000' },
        }),
      'too_large',
    ],
    [
      'trop lourde (lue)',
      () => new Response(new Uint8Array(64).fill(1), { headers: { 'content-type': 'image/png' } }),
      'too_large',
    ],
    [
      'délai dépassé',
      () => Promise.reject(Object.assign(new Error('t'), { name: 'TimeoutError' })),
      'timeout',
    ],
    ['réseau en panne', () => Promise.reject(new TypeError('fetch failed')), 'fetch_failed'],
  ])(
    'échec (%s) : adresse d’origine gardée, échec noté, sans exception',
    async (_, respond, reason) => {
      const s = setup(respond, { maxBytes: 32 });
      const dto = dtoWith([photo(1)]);
      await s.photos.rewrite(BELLA_ID, dto);
      await s.photos.idle();
      const row = [...s.mem.rows.values()][0];
      expect(row).toMatchObject({ status: 'failed', error: reason });
      expect(s.files.size).toBe(0);
      expect(images(await s.photos.rewrite(BELLA_ID, dto))).toEqual([photo(1)]);
      expect(s.logs.join('\n')).not.toContain('Bearer');
    },
  );

  it('stockage en échec : noté sans journaliser de clé, nouvel essai après le délai', async () => {
    const mem = memoryStore();
    const net = fakeFetch(png);
    let fail = true;
    let t = 0;
    const logs: string[] = [];
    const photos = createMenuPhotos({
      store: mem.store,
      storage: {
        put: () =>
          fail
            ? Promise.reject(new Error('Stockage du fichier en échec (403)'))
            : Promise.resolve('ok'),
      },
      supabaseUrl: SUPABASE,
      fetch: net.fetch,
      now: () => new Date(t),
      log: (m, d) => logs.push(`${m} ${JSON.stringify(d)}`),
      refreshMs: 1,
      retryAfterMs: 1000,
    });
    await photos.rewrite(BELLA_ID, dtoWith([photo(1)]));
    await photos.idle();
    expect([...mem.rows.values()][0]).toMatchObject({ status: 'failed', error: 'storage_failed' });
    fail = false;
    // Avant le délai : pas de nouvel essai.
    await photos.rewrite(BELLA_ID, dtoWith([photo(1)]));
    await photos.idle();
    expect(net.calls).toHaveLength(1);
    // Le suivi en mémoire est daté par l'horloge réelle : on avance bien au-delà du délai.
    t = Date.now() + 10_000;
    await photos.rewrite(BELLA_ID, dtoWith([photo(1)]));
    await photos.idle();
    expect(net.calls).toHaveLength(2);
    expect([...mem.rows.values()][0]).toMatchObject({ status: 'ready' });
  });

  it('relit l’état des copies au plus toutes les 60 s (autres instances)', async () => {
    const s = setup();
    await s.photos.rewrite(BELLA_ID, dtoWith([]));
    await s.photos.rewrite(BELLA_ID, dtoWith([]));
    expect(s.mem.reads()).toBe(1);
    s.advance(61_000);
    await s.photos.rewrite(BELLA_ID, dtoWith([]));
    expect(s.mem.reads()).toBe(2);
  });

  it('base indisponible : carte servie telle quelle, aucune copie programmée', async () => {
    const s = setup();
    const photos = createMenuPhotos({
      store: { ...s.mem.store, listForTenant: () => Promise.reject(new Error('base')) },
      storage: { put: () => Promise.resolve('ok') },
      supabaseUrl: SUPABASE,
      fetch: s.net.fetch,
      log: () => undefined,
    });
    const dto = dtoWith([photo(1)]);
    expect(await photos.rewrite(BELLA_ID, dto)).toBe(dto);
    expect(s.net.calls).toEqual([]);
  });
});

describe('carte servie avec les photos allégées', () => {
  const menu: Menu = {
    restaurantId: BELLA_RESTO,
    categories: [{ id: 'menus', name: 'Menus', position: 1 }],
    products: [
      {
        id: 'prd1',
        categoryId: 'menus',
        name: 'Menu Tasty',
        description: null,
        priceCents: cents(900),
        modePrices: { pickup: cents(900), delivery: cents(1080) },
        imageUrl: photo(1),
        available: true,
        allergens: [],
        optionGroups: [],
      },
    ],
    catalogRules: [],
  };

  it('application et aperçu du back-office : adresse d’origine, puis adresse transformée', async () => {
    const s = setup();
    const app = testSetup({
      menus: createMenuCache(
        { fetchMenu: () => Promise.resolve(menu) },
        { ttlMs: 60_000, maxStaleMs: 0 },
      ),
      menuPhotos: s.photos,
    }).app;
    const path = `/v1/tenants/bella/restaurants/${BELLA_RESTO}/menu`;
    const before = menuSchema.parse(await (await app.request(path)).json());
    expect(before.categories[0]?.products[0]?.imageUrl).toBe(photo(1));
    await s.photos.idle();
    const after = menuSchema.parse(await (await app.request(path)).json());
    expect(after.categories[0]?.products[0]?.imageUrl).toBe(rendered(photo(1)));

    const admin = adminMenuSchema.parse(
      await (
        await app.request(`/v1/admin/restaurants/${BELLA_RESTO}/menu`, {
          headers: {
            Authorization: `Bearer ${await sessionToken('gerant@bella.test')}`,
            'X-Tenant-Id': BELLA_ID,
          },
        })
      ).json(),
    );
    expect(admin.categories[0]?.products[0]?.imageUrl).toBe(rendered(photo(1)));
    // L'avertissement « sans photo » reste calculé sur la carte de Splash360.
    expect(admin.warnings).toEqual([]);
  });
});
