import {
  createDemoLoyaltyProvider,
  createMemoryDemoLoyaltyStore,
  type LoyaltyProgram,
} from '@splash360/api-loyalty';
import { adminLegalDocumentsSchema, publicLegalSchema } from '@splash360/contracts';
import { LOYALTY_RULES_VERSION, PRIVACY_POLICY_VERSION, TERMS_VERSION } from '@splash360/core';
import { createMemoryMemberConsentStore } from '@splash360/db';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { BELLA_ID, GREEN_ID, sessionToken, testSetup } from '../test-fixtures';

const json = { 'Content-Type': 'application/json' };

async function as(email: string, tenantId?: string) {
  return {
    Authorization: `Bearer ${await sessionToken(email)}`,
    ...(tenantId ? { 'X-Tenant-Id': tenantId } : {}),
    ...json,
  };
}

const publishedSchema = z.object({
  kind: z.string(),
  version: z.string(),
  published: z.boolean(),
});

const publish = async (
  setup: ReturnType<typeof testSetup>,
  kind: string,
  body: string,
  email = 'gerant@bella.test',
) =>
  setup.app.request(`/v1/admin/legal/documents/${kind}`, {
    method: 'PUT',
    headers: await as(email),
    body: JSON.stringify({ body }),
  });

describe('documents légaux de l’enseigne (lot 27)', () => {
  it('publie une version datée, puis .2 le même jour ; rien si le texte ne change pas', async () => {
    const setup = testSetup();
    const first = await publish(setup, 'privacy', 'Politique de confidentialité de Bella.');
    expect(first.status).toBe(201);
    expect(publishedSchema.parse(await first.json())).toMatchObject({
      version: '2026-11-24',
      published: true,
    });
    expect(setup.admin.audit.at(-1)).toMatchObject({
      tenantId: BELLA_ID,
      action: 'legal.publish',
      target: 'privacy',
      detail: { version: '2026-11-24' },
    });
    const same = await publish(setup, 'privacy', 'Politique de confidentialité de Bella.');
    expect(same.status).toBe(200);
    expect(publishedSchema.parse(await same.json()).published).toBe(false);
    const second = await publish(setup, 'privacy', 'Politique corrigée.');
    expect(publishedSchema.parse(await second.json()).version).toBe('2026-11-24.2');

    const page = adminLegalDocumentsSchema.parse(
      await (
        await setup.app.request('/v1/admin/legal/documents', {
          headers: await as('gerant@bella.test'),
        })
      ).json(),
    );
    const privacy = page.documents.find((d) => d.kind === 'privacy');
    expect(privacy?.current).toMatchObject({
      version: '2026-11-24.2',
      body: 'Politique corrigée.',
    });
    expect(privacy?.history.map((h) => h.version)).toEqual(['2026-11-24.2', '2026-11-24']);
    expect(page.documents.find((d) => d.kind === 'terms')).toMatchObject({
      current: null,
      defaultVersion: TERMS_VERSION,
    });
  });

  it('refuse un texte vide, un document inconnu, un équipier, et cloisonne les enseignes', async () => {
    const setup = testSetup();
    expect((await publish(setup, 'terms', '   ')).status).toBe(400);
    expect((await publish(setup, 'cookies', 'x')).status).toBe(404);
    expect((await publish(setup, 'terms', 'x', 'equipe@bella.test')).status).toBe(403);
    await publish(setup, 'terms', 'CGV Bella');
    const green = adminLegalDocumentsSchema.parse(
      await (
        await setup.app.request('/v1/admin/legal/documents', {
          headers: await as('admin@splash360.test', GREEN_ID),
        })
      ).json(),
    );
    expect(green.documents.every((d) => d.current === null)).toBe(true);
  });

  it('l’application lit les trois documents et leur version ; textes d’attente sinon', async () => {
    const setup = testSetup();
    const read = async () =>
      publicLegalSchema.parse(await (await setup.app.request('/v1/tenants/bella/legal')).json());
    const before = await read();
    expect(before.documents).toEqual({
      terms: { version: TERMS_VERSION, text: null },
      loyalty_rules: { version: LOYALTY_RULES_VERSION, text: null },
      privacy: { version: PRIVACY_POLICY_VERSION, text: null },
    });
    await publish(setup, 'terms', 'CGV publiées');
    await publish(setup, 'loyalty_rules', 'Règlement du club');
    const after = await read();
    // Champ historique : les versions installées de l'application lisent toujours `text`.
    expect(after.text).toBe('CGV publiées');
    expect(after.documents?.terms).toEqual({ version: '2026-11-24', text: 'CGV publiées' });
    expect(after.documents?.loyalty_rules.text).toBe('Règlement du club');
    expect(after.documents?.privacy.text).toBeNull();
  });

  it('l’ancien champ du studio publie les conditions générales', async () => {
    const setup = testSetup();
    const headers = await as('gerant@bella.test');
    await setup.app.request('/v1/admin/legal', {
      method: 'PUT',
      headers,
      body: JSON.stringify({ text: 'CGV depuis le studio' }),
    });
    const legacy = z
      .object({ text: z.string().nullable() })
      .parse(await (await setup.app.request('/v1/admin/legal', { headers })).json());
    expect(legacy.text).toBe('CGV depuis le studio');
    const page = adminLegalDocumentsSchema.parse(
      await (await setup.app.request('/v1/admin/legal/documents', { headers })).json(),
    );
    expect(page.documents.find((d) => d.kind === 'terms')?.current?.version).toBe('2026-11-24');
  });

  it('enregistre à l’inscription au club la version publiée par l’enseigne', async () => {
    const programs = new Map<string, LoyaltyProgram>([
      [
        'S360-DEMO-BELLA',
        { name: 'Club Bella', pointsPerEuro: 10, welcomePoints: 100, rewards: [] },
      ],
    ]);
    const consents = createMemoryMemberConsentStore();
    const setup = testSetup({
      loyalty: createDemoLoyaltyProvider(
        createMemoryDemoLoyaltyStore(),
        () => 'carte-1-0000-0000-0000',
        programs,
      ),
      loyaltyDemoLogin: true,
      memberConsents: consents,
    });
    await publish(setup, 'terms', 'CGV v1');
    await publish(setup, 'terms', 'CGV v2');
    await publish(setup, 'privacy', 'Politique');
    const res = await setup.app.request('/v1/tenants/bella/loyalty/join', {
      method: 'POST',
      headers: json,
      body: JSON.stringify({
        name: 'Camille',
        email: 'camille@example.fr',
        phone: null,
        acceptedTerms: true,
        acceptedLoyaltyRules: true,
        ageConfirmed: true,
      }),
    });
    expect(res.status).toBe(201);
    const versions = Object.fromEntries(consents.rows().map((r) => [r.kind, r.documentVersion]));
    expect(versions).toMatchObject({
      terms: '2026-11-24.2',
      privacy_notice: '2026-11-24',
      loyalty_rules: LOYALTY_RULES_VERSION,
      age: TERMS_VERSION,
    });
  });
});
