import {
  createDemoLoyaltyProvider,
  createMemoryDemoLoyaltyStore,
  type LoyaltyProgram,
} from '@splash360/api-loyalty';
import { clubMemberSchema, loyaltySessionSchema, memberConsentsSchema } from '@splash360/contracts';
import { MARKETING_CONSENT_VERSION, TERMS_VERSION } from '@splash360/core';
import { createMemoryMemberConsentStore, createMemoryOtpStore } from '@splash360/db';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { createOtpDeps, type SmsSender } from '../loyalty/otp';
import { sessionToken, testSetup } from '../test-fixtures';

/** Consentements RGPD du club (ADR 0032) : inscription, préférences, back-office. */
const programs = new Map<string, LoyaltyProgram>([
  ['S360-DEMO-BELLA', { name: 'Club Bella', pointsPerEuro: 10, welcomePoints: 100, rewards: [] }],
]);
const NOW = new Date('2026-11-29T10:00:00.000Z');
const base = '/v1/tenants/bella';
const json = { 'Content-Type': 'application/json' };
const mandatory = { acceptedTerms: true, acceptedLoyaltyRules: true, ageConfirmed: true } as const;

function setup(options: { otp?: boolean } = {}) {
  let n = 0;
  const loyalty = createDemoLoyaltyProvider(
    createMemoryDemoLoyaltyStore(),
    () => `carte-${++n}-0000-0000-0000`,
    programs,
  );
  const consents = createMemoryMemberConsentStore(() => NOW);
  const sent: string[] = [];
  let seed = 0;
  const sms: SmsSender = {
    configured: true,
    send(_to, _sender, text) {
      sent.push(text);
      return Promise.resolve();
    },
  };
  const otp = options.otp
    ? createOtpDeps({
        store: createMemoryOtpStore(() => NOW),
        sms,
        notifier: { email: () => Promise.resolve() },
        emailConfigured: true,
        baseSecret: 'secret-de-test-0123456789abcdefghij',
        debugEcho: false,
        environment: 'recette',
        randomBytes: () => new Uint8Array([0, 1, (seed += 7), 64]),
        log: () => undefined,
        now: () => NOW,
      })
    : undefined;
  const s = testSetup({
    loyalty,
    loyaltyDemoLogin: !options.otp,
    memberConsents: consents,
    ...(otp ? { otp } : {}),
  });
  const lastCode = () => /^(\d{6})/.exec(sent.at(-1) ?? '')?.[1] ?? '';
  return { ...s, consents, lastCode };
}
type Setup = ReturnType<typeof setup>;

const call = (s: Setup, method: string, path: string, body?: unknown, token?: string) =>
  s.app.request(`${base}${path}`, {
    method,
    headers: { ...json, ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });

const joinBody = (extra: Record<string, unknown>) => ({
  name: 'Camille',
  email: 'camille@example.fr',
  phone: null,
  ...extra,
});

async function join(s: Setup, extra: Record<string, unknown> = mandatory) {
  const res = await call(s, 'POST', '/loyalty/join', joinBody(extra));
  expect(res.status).toBe(201);
  const session = loyaltySessionSchema.parse(await res.json());
  return { token: session.memberToken, id: session.memberToken.split('.')[1] ?? '' };
}

const kinds = (s: Setup, memberId: string) =>
  s.consents
    .rows()
    .filter((r) => r.memberId === memberId)
    .map((r) => [r.kind, r.granted, r.source]);

describe('inscription : cases obligatoires et preuve', () => {
  it('refuse l’inscription sans conditions, règlement ou âge, sans rien créer', async () => {
    const s = setup();
    for (const extra of [
      {},
      { ...mandatory, acceptedTerms: false },
      { ...mandatory, acceptedLoyaltyRules: false },
      { ...mandatory, ageConfirmed: false },
      { acceptedTerms: true, marketingEmail: true },
    ]) {
      const res = await call(s, 'POST', '/loyalty/join', joinBody(extra));
      expect(res.status).toBe(400);
    }
    expect(s.consents.rows()).toEqual([]);
  });

  it('journalise chaque case avec sa version, sa date et la source « signup »', async () => {
    const s = setup();
    const m = await join(s, { ...mandatory, marketingSms: true, marketingEmail: false });
    expect(kinds(s, m.id)).toEqual([
      ['terms', true, 'signup'],
      ['loyalty_rules', true, 'signup'],
      ['age', true, 'signup'],
      ['privacy_notice', true, 'signup'],
      ['marketing_sms', true, 'signup'],
      ['marketing_email', false, 'signup'],
    ]);
    expect(s.consents.rows()[0]).toMatchObject({
      tenantId: '00000000-0000-4000-8000-000000000001',
      documentVersion: TERMS_VERSION,
      recordedAt: NOW.toISOString(),
    });
  });

  it('ancienne application : « acceptedTerms » seul accepté, offres refusées', async () => {
    const s = setup();
    const m = await join(s, { acceptedTerms: true });
    expect(kinds(s, m.id)).toEqual([
      ['terms', true, 'signup_legacy'],
      ['loyalty_rules', true, 'signup_legacy'],
      ['marketing_sms', false, 'signup_legacy'],
      ['marketing_email', false, 'signup_legacy'],
    ]);
  });

  it('connexion par code : consentements exigés et journalisés à la création du compte', async () => {
    const s = setup({ otp: true });
    await call(s, 'POST', '/loyalty/otp/start', { channel: 'sms', identifier: '0600000021' });
    const code = s.lastCode();
    const verify = (extra: Record<string, unknown>) =>
      call(s, 'POST', '/loyalty/otp/verify', {
        channel: 'sms',
        identifier: '0600000021',
        code,
        ...extra,
      });
    expect(await (await verify({})).json()).toEqual({ needsName: true });
    expect((await verify({ ...mandatory, ageConfirmed: false })).status).toBe(400);
    expect(s.consents.rows()).toEqual([]);
    const done = await verify({ ...mandatory, marketingEmail: true });
    expect(done.status).toBe(201);
    const session = loyaltySessionSchema.parse(await done.json());
    const id = session.memberToken.split('.')[1] ?? '';
    expect(kinds(s, id)).toContainEqual(['marketing_email', true, 'signup']);
    expect(kinds(s, id)).toContainEqual(['marketing_sms', false, 'signup']);
    expect(kinds(s, id)).toHaveLength(6);
  });

  it('connexion d’un compte existant : rien de nouveau au journal', async () => {
    const s = setup({ otp: true });
    await call(s, 'POST', '/loyalty/otp/start', { channel: 'sms', identifier: '0600000022' });
    await call(s, 'POST', '/loyalty/otp/verify', {
      channel: 'sms',
      identifier: '0600000022',
      code: s.lastCode(),
      acceptedTerms: true,
    });
    expect(s.consents.rows()).toHaveLength(4);
  });
});

describe('préférences de communication (Compte)', () => {
  it('lecture : date d’acceptation des conditions et offres choisies', async () => {
    const s = setup();
    const m = await join(s, { ...mandatory, marketingSms: true });
    expect((await call(s, 'GET', '/loyalty/me/consents')).status).toBe(401);
    const res = await call(s, 'GET', '/loyalty/me/consents', undefined, m.token);
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    expect(memberConsentsSchema.parse(await res.json())).toEqual({
      termsAcceptedAt: NOW.toISOString(),
      termsVersion: TERMS_VERSION,
      loyaltyRulesAcceptedAt: NOW.toISOString(),
      loyaltyRulesVersion: TERMS_VERSION,
      marketingSms: true,
      marketingEmail: false,
    });
  });

  it('retrait et accord journalisés avec la source « account », seulement s’ils changent', async () => {
    const s = setup();
    const m = await join(s, { ...mandatory, marketingSms: true });
    const patch = (body: unknown, token: string | null = m.token) =>
      call(s, 'PATCH', '/loyalty/me/consents', body, token ?? undefined);
    expect((await patch({ marketingSms: false }, null)).status).toBe(401);
    expect((await patch({})).status).toBe(400);
    expect((await patch({ terms: false })).status).toBe(400);

    const res = await patch({ marketingSms: false, marketingEmail: true });
    expect(res.status).toBe(200);
    expect(memberConsentsSchema.parse(await res.json())).toMatchObject({
      marketingSms: false,
      marketingEmail: true,
    });
    await patch({ marketingSms: false });
    const account = s.consents.rows().filter((r) => r.source === 'account');
    expect(account.map((r) => [r.kind, r.granted, r.documentVersion])).toEqual([
      ['marketing_sms', false, MARKETING_CONSENT_VERSION],
      ['marketing_email', true, MARKETING_CONSENT_VERSION],
    ]);
    // L'inscription reste dans le journal : l'historique prouve le changement.
    expect(s.consents.rows().filter((r) => r.kind === 'marketing_sms')).toHaveLength(2);
  });

  it('compte effacé : préférences refusées', async () => {
    const s = setup();
    const m = await join(s);
    expect((await call(s, 'DELETE', '/loyalty/me', undefined, m.token)).status).toBe(204);
    expect(
      (await call(s, 'PATCH', '/loyalty/me/consents', { marketingSms: true }, m.token)).status,
    ).toBe(401);
  });

  it('sans journal configuré : préférences indisponibles, inscription possible', async () => {
    const loyalty = createDemoLoyaltyProvider(
      createMemoryDemoLoyaltyStore(),
      () => 'carte-1-0000-0000-0000',
      programs,
    );
    const app = testSetup({ loyalty, loyaltyDemoLogin: true }).app;
    const res = await app.request(`${base}/loyalty/join`, {
      method: 'POST',
      headers: json,
      body: JSON.stringify(joinBody(mandatory)),
    });
    const session = loyaltySessionSchema.parse(await res.json());
    const get = await app.request(`${base}/loyalty/me/consents`, {
      headers: { Authorization: `Bearer ${session.memberToken}` },
    });
    expect(get.status).toBe(404);
  });
});

describe('back-office : consentements dans la liste du club', () => {
  it('montre les offres et la date des conditions aux rôles qui voient le fichier clients', async () => {
    const s = setup();
    await join(s, { ...mandatory, marketingEmail: true });
    const headers = {
      ...json,
      Authorization: `Bearer ${await sessionToken('manager@bella.test')}`,
    };
    const res = await s.app.request('/v1/admin/loyalty/members', { headers });
    const [member] = z
      .object({ members: z.array(clubMemberSchema) })
      .parse(await res.json()).members;
    expect(member?.consents).toEqual({
      marketingSms: false,
      marketingEmail: true,
      termsAcceptedAt: NOW.toISOString(),
    });
  });
});
