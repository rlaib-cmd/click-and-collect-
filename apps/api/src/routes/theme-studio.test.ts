import {
  heroUploadResultSchema,
  tenantConfigSchema,
  themeDraftStateSchema,
  themePreviewLinkSchema,
} from '@splash360/contracts';
import { describe, expect, it } from 'vitest';
import { createMemoryAssetStorage } from '../admin/logo';
import { GREEN_ID, sessionToken, testSetup } from '../test-fixtures';

const json = { 'Content-Type': 'application/json' };
const as = async (email: string, tenantId?: string) => ({
  Authorization: `Bearer ${await sessionToken(email)}`,
  ...(tenantId ? { 'X-Tenant-Id': tenantId } : {}),
  ...json,
});

const draft = {
  primaryColor: '#0B6E4F',
  mode: 'dark',
  logoUrl: 'https://cdn.example.fr/logo.png',
  tagline: 'Nouveau slogan',
  style: { header: 'brand', corners: 'pill', uppercaseTitles: true, pattern: 'checker' },
  loyaltyColor: '#F2B705',
  heroImageUrl: 'https://cdn.example.fr/affiche.jpg',
} as const;

const config = async (app: ReturnType<typeof testSetup>['app'], query = '') =>
  tenantConfigSchema.parse(await (await app.request(`/v1/tenants/bella/config${query}`)).json());

describe('studio design : brouillon et publication (lot 12)', () => {
  it('le brouillon ne change pas l’application avant publication', async () => {
    const { app } = testSetup();
    const headers = await as('gerant@bella.test');
    const put = await app.request('/v1/admin/theme/draft', {
      method: 'PUT',
      headers,
      body: JSON.stringify(draft),
    });
    expect(put.status).toBe(204);

    const state = themeDraftStateSchema.parse(
      await (await app.request('/v1/admin/theme/draft', { headers })).json(),
    );
    expect(state.draft).toEqual(draft);
    expect(state.live.primaryColor).toBe('#C8102E');
    expect((await config(app)).theme.primaryColor).toBe('#C8102E');

    const publish = await app.request('/v1/admin/theme/publish', { method: 'POST', headers });
    expect(publish.status).toBe(200);
    expect(await publish.json()).toMatchObject({
      changes: expect.arrayContaining(['primaryColor', 'logoUrl', 'mode', 'heroImageUrl']),
    });
    expect((await config(app)).theme).toEqual(draft);
    const after = themeDraftStateSchema.parse(
      await (await app.request('/v1/admin/theme/draft', { headers })).json(),
    );
    expect(after.draft).toBeNull();
  });

  it('annuler efface le brouillon ; publier sans brouillon est refusé', async () => {
    const { app } = testSetup();
    const headers = await as('gerant@bella.test');
    await app.request('/v1/admin/theme/draft', {
      method: 'PUT',
      headers,
      body: JSON.stringify(draft),
    });
    expect((await app.request('/v1/admin/theme/discard', { method: 'POST', headers })).status).toBe(
      204,
    );
    expect((await app.request('/v1/admin/theme/publish', { method: 'POST', headers })).status).toBe(
      409,
    );
    expect((await config(app)).theme.primaryColor).toBe('#C8102E');
  });

  it('réservé aux administrateurs ; un design invalide est refusé', async () => {
    const { app } = testSetup();
    const staff = await as('equipe@bella.test');
    expect((await app.request('/v1/admin/theme/draft', { headers: staff })).status).toBe(403);
    const bad = await app.request('/v1/admin/theme/draft', {
      method: 'PUT',
      headers: await as('gerant@bella.test'),
      body: JSON.stringify({ ...draft, primaryColor: 'rouge' }),
    });
    expect(bad.status).toBe(400);
  });
});

describe('studio design : lien d’aperçu (lot 12)', () => {
  it('le lien montre le brouillon de son enseigne, et seulement elle', async () => {
    const setup = testSetup();
    const headers = await as('gerant@bella.test');
    await setup.app.request('/v1/admin/theme/draft', {
      method: 'PUT',
      headers,
      body: JSON.stringify(draft),
    });
    const link = themePreviewLinkSchema.parse(
      await (
        await setup.app.request('/v1/admin/theme/preview-link', { method: 'POST', headers })
      ).json(),
    );
    const token = encodeURIComponent(link.token);
    const res = await setup.app.request(`/v1/tenants/bella/config?preview=${token}`);
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    const preview = tenantConfigSchema.parse(await res.json());
    expect(preview.preview).toBe(true);
    expect(preview.theme).toEqual(draft);

    // Autre enseigne : le jeton ne vaut rien, version publiée sans erreur.
    const other = await setup.app.request(`/v1/tenants/greenbowl/config?preview=${token}`);
    expect(other.status).toBe(200);
    expect(tenantConfigSchema.parse(await other.json()).preview).toBeUndefined();
  });

  it('un jeton faux ou expiré sert la version publiée', async () => {
    let now = new Date('2026-11-23T12:00:00Z');
    const setup = testSetup({ now: () => now });
    const headers = await as('gerant@bella.test');
    await setup.app.request('/v1/admin/theme/draft', {
      method: 'PUT',
      headers,
      body: JSON.stringify(draft),
    });
    const link = themePreviewLinkSchema.parse(
      await (
        await setup.app.request('/v1/admin/theme/preview-link', { method: 'POST', headers })
      ).json(),
    );
    expect((await config(setup.app, '?preview=faux')).theme.primaryColor).toBe('#C8102E');
    now = new Date(now.getTime() + 31 * 60_000);
    const expired = await config(setup.app, `?preview=${encodeURIComponent(link.token)}`);
    expect(expired.preview).toBeUndefined();
    expect(expired.theme.primaryColor).toBe('#C8102E');
  });
});

describe('studio design : logo téléversé (lot 12)', () => {
  const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);

  it('range le logo dans le dossier de l’enseigne et le met au brouillon', async () => {
    const { storage, files } = createMemoryAssetStorage();
    const { app } = testSetup({ assets: storage });
    const headers = await as('gerant@bella.test');
    const res = await app.request('/v1/admin/theme/logo', {
      method: 'POST',
      headers: { ...headers, 'Content-Type': 'image/png' },
      body: png,
    });
    expect(res.status).toBe(201);
    const { logoUrl } = (await res.json()) as { logoUrl: string };
    expect([...files.keys()][0]).toMatch(
      /^00000000-0000-4000-8000-000000000001\/logo-[0-9a-f]{16}\.png$/,
    );
    const state = themeDraftStateSchema.parse(
      await (await app.request('/v1/admin/theme/draft', { headers })).json(),
    );
    expect(state.draft?.logoUrl).toBe(logoUrl);
    expect(state.live.logoUrl).toBeNull();
  });

  it('refuse un SVG, un fichier trop lourd et le personnel', async () => {
    const { storage, files } = createMemoryAssetStorage();
    const { app } = testSetup({ assets: storage });
    const headers = await as('gerant@bella.test');
    const svg = await app.request('/v1/admin/theme/logo', {
      method: 'POST',
      headers: { ...headers, 'Content-Type': 'image/svg+xml' },
      body: '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>',
    });
    expect(svg.status).toBe(400);
    const big = new Uint8Array(2 * 1024 * 1024 + 10);
    big.set(png);
    const heavy = await app.request('/v1/admin/theme/logo', {
      method: 'POST',
      headers: { ...headers, 'Content-Type': 'image/png' },
      body: big,
    });
    expect(heavy.status).toBe(413);
    const staff = await app.request('/v1/admin/theme/logo', {
      method: 'POST',
      headers: { ...(await as('equipe@bella.test')), 'Content-Type': 'image/png' },
      body: png,
    });
    expect(staff.status).toBe(403);
    expect(files.size).toBe(0);
  });

  it('sans stockage configuré, le téléversement est indisponible', async () => {
    const { app } = testSetup();
    const res = await app.request('/v1/admin/theme/logo', {
      method: 'POST',
      headers: { ...(await as('gerant@bella.test')), 'Content-Type': 'image/png' },
      body: png,
    });
    expect(res.status).toBe(503);
  });

  it('le cloisonnement des enseignes vaut aussi pour le brouillon', async () => {
    const { app } = testSetup();
    await app.request('/v1/admin/theme/draft', {
      method: 'PUT',
      headers: await as('gerant@bella.test'),
      body: JSON.stringify(draft),
    });
    const res = await app.request('/v1/admin/theme/draft', {
      headers: await as('gerant@bella.test', GREEN_ID),
    });
    // Le gérant de Bella ne choisit pas d'autre enseigne : sa propre enseigne lui est imposée.
    const state = themeDraftStateSchema.parse(await res.json());
    expect(state.draft).toEqual(draft);
  });
});

describe('studio design : visuel d’accueil (ADR 0035)', () => {
  const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46, 1, 2, 3]);
  const post = (
    app: ReturnType<typeof testSetup>['app'],
    headers: Record<string, string>,
    body: Uint8Array | string,
    type = 'image/jpeg',
  ) =>
    app.request('/v1/admin/theme/hero', {
      method: 'POST',
      headers: { ...headers, 'Content-Type': type },
      body,
    });
  const draftState = async (
    app: ReturnType<typeof testSetup>['app'],
    headers: Record<string, string>,
  ) =>
    themeDraftStateSchema.parse(
      await (await app.request('/v1/admin/theme/draft', { headers })).json(),
    );

  it('range le visuel, le met au brouillon, puis la publication l’expose à l’application', async () => {
    const { storage, files } = createMemoryAssetStorage();
    const setup = testSetup({ assets: storage });
    const headers = await as('gerant@bella.test');
    const res = await post(setup.app, headers, jpeg);
    expect(res.status).toBe(201);
    const { heroImageUrl } = heroUploadResultSchema.parse(await res.json());
    const [path] = [...files.keys()];
    expect(path).toMatch(/^00000000-0000-4000-8000-000000000001\/hero-[0-9a-f]{16}\.jpg$/);
    expect(files.get(path ?? '')?.contentType).toBe('image/jpeg');

    const state = await draftState(setup.app, headers);
    expect(state.draft?.heroImageUrl).toBe(heroImageUrl);
    expect(state.live.heroImageUrl).toBeNull();
    // Le reste du design est conservé, rien ne change pour les clients avant publication.
    expect(state.draft?.primaryColor).toBe('#C8102E');
    expect((await config(setup.app)).theme.heroImageUrl).toBeNull();
    expect(setup.admin.audit.map((a) => a.action)).toContain('theme.hero_upload');

    const publish = await setup.app.request('/v1/admin/theme/publish', { method: 'POST', headers });
    expect(await publish.json()).toEqual({ changes: ['heroImageUrl'] });
    expect((await config(setup.app)).theme.heroImageUrl).toBe(heroImageUrl);
  });

  it('retirer le visuel le remet à null dans le brouillon, journalisé', async () => {
    const { storage } = createMemoryAssetStorage();
    const setup = testSetup({ assets: storage });
    const headers = await as('gerant@bella.test');
    await post(setup.app, headers, jpeg);
    await setup.app.request('/v1/admin/theme/publish', { method: 'POST', headers });
    const del = await setup.app.request('/v1/admin/theme/hero', { method: 'DELETE', headers });
    expect(del.status).toBe(204);
    const state = await draftState(setup.app, headers);
    expect(state.draft?.heroImageUrl).toBeNull();
    expect(state.live.heroImageUrl).not.toBeNull();
    expect(setup.admin.audit.map((a) => a.action)).toContain('theme.hero_remove');
    await setup.app.request('/v1/admin/theme/publish', { method: 'POST', headers });
    expect((await config(setup.app)).theme.heroImageUrl).toBeNull();
  });

  it('refuse un mauvais format, un fichier de plus de 3 Mo et le personnel', async () => {
    const { storage, files } = createMemoryAssetStorage();
    const { app } = testSetup({ assets: storage });
    const headers = await as('gerant@bella.test');
    expect((await post(app, headers, 'GIF89a……', 'image/gif')).status).toBe(400);
    // Plus lourd que le logo (2 Mo) mais sous 3 Mo : accepté.
    const ok = new Uint8Array(2.5 * 1024 * 1024);
    ok.set(jpeg);
    expect((await post(app, headers, ok)).status).toBe(201);
    const big = new Uint8Array(3 * 1024 * 1024 + 10);
    big.set(jpeg);
    expect((await post(app, headers, big)).status).toBe(413);
    const staff = await as('equipe@bella.test');
    expect((await post(app, staff, jpeg)).status).toBe(403);
    expect(
      (await app.request('/v1/admin/theme/hero', { method: 'DELETE', headers: staff })).status,
    ).toBe(403);
    expect(files.size).toBe(1);
  });

  it('sans stockage configuré, le téléversement est indisponible', async () => {
    const { app } = testSetup();
    expect((await post(app, await as('gerant@bella.test'), jpeg)).status).toBe(503);
  });
});
