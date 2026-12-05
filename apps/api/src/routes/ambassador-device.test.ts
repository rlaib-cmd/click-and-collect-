import {
  createDemoLoyaltyProvider,
  createMemoryDemoLoyaltyStore,
  type LoyaltyProgram,
} from '@splash360/api-loyalty';
import {
  adminAmbassadorEntriesSchema,
  ambassadorEntrySchema,
  apiErrorSchema,
  loyaltySessionSchema,
} from '@splash360/contracts';
import {
  createMemoryAmbassadorStore,
  createMemoryPosSalesStore,
  createMemoryRestaurantStore,
} from '@splash360/db';
import { describe, expect, it } from 'vitest';
import type { SalesSource } from '../loyalty/ticket-check';
import { BELLA_ID, BELLA_RESTO, NOW, restaurants, sessionToken, testSetup } from '../test-fixtures';
import { photoFromDevice } from './ambassador';

/**
 * Lot 30 (ADR 0039) : ticket et photo reconnus sur le téléphone. Seuls les champs lus partent
 * au serveur (jamais la photo) ; ils sont contrôlés ici, et l'achat n'est reconnu qu'une fois la
 * vente retrouvée encaissée dans l'export Splash360, comme pour un ticket photographié.
 */
const programs = new Map<string, LoyaltyProgram>([
  ['S360-DEMO-BELLA', { name: 'Club Bella', pointsPerEuro: 10, welcomePoints: 100, rewards: [] }],
]);

/** Identifiants de vente factices (aucun identifiant réel dans le dépôt). */
const PAID = '6f1c1c2e-0000-4000-8000-00000000000b';
const FORGED = '6f1c1c2e-0000-4000-8000-0000000000ff';
const HOUR = 3600_000;

/** Export simulé : une vente encaissée (ou annulée) du 24/11, restaurant branché 164. */
function salesSource(status: 'confirmed' | 'deleted' = 'confirmed'): SalesSource {
  return {
    fetchPage: () =>
      Promise.resolve({
        ok: true,
        page: {
          sales: [
            {
              ticketId: PAID,
              restaurantId: '164',
              jourComptable: '2026-11-24',
              status,
              totalCents: 1230,
            },
          ],
          hasNextPage: false,
          skipped: 0,
        },
      }),
  };
}

function setup(status: 'confirmed' | 'deleted' = 'confirmed') {
  let n = 0;
  let clock = NOW;
  const loyalty = createDemoLoyaltyProvider(
    createMemoryDemoLoyaltyStore(),
    () => `carte-${++n}-0000-0000-0000`,
    programs,
  );
  const ambassador = createMemoryAmbassadorStore(
    { [BELLA_ID]: { enabled: true, instagramHandle: 'pizzeriabella', bonusPoints: 50 } },
    { splash360Ids: { [BELLA_ID]: 'S360-DEMO-BELLA' } },
  );
  const s = testSetup({
    loyalty,
    loyaltyDemoLogin: true,
    ambassador,
    rateLimits: { orders: 50, reads: 5000, photos: 50 },
    restaurants: createMemoryRestaurantStore(
      restaurants.map((r) =>
        r.id === BELLA_RESTO ? { ...r, splash360Id: '164', splash360Live: true } : r,
      ),
    ),
    posSales: createMemoryPosSalesStore(),
    salesSource: salesSource(status),
    now: () => clock,
  });
  return {
    ...s,
    loyalty,
    ambassador,
    at(hours: number) {
      clock = new Date(NOW.getTime() + hours * HOUR);
    },
  };
}
type Setup = ReturnType<typeof setup>;

const json = { 'Content-Type': 'application/json' };
async function join(s: Setup, email = 'camille@example.fr') {
  const res = await s.app.request('/v1/tenants/bella/loyalty/join', {
    method: 'POST',
    headers: json,
    body: JSON.stringify({ name: 'Camille', email, phone: null, acceptedTerms: true }),
  });
  return loyaltySessionSchema.parse(await res.json()).memberToken;
}
const member = (token: string) => ({ ...json, Authorization: `Bearer ${token}` });
const enter = (s: Setup, token: string, body: Record<string, unknown>) =>
  s.app.request('/v1/tenants/bella/ambassador/entries', {
    method: 'POST',
    headers: member(token),
    body: JSON.stringify({ instagramHandle: 'camille.b', ...body }),
  });
const errorOf = async (res: Response) => apiErrorSchema.parse(await res.json()).error.message;
const staff = async (email: string) => ({
  ...json,
  Authorization: `Bearer ${await sessionToken(email)}`,
  'X-Tenant-Id': BELLA_ID,
});
const scan = (patch: Record<string, unknown> = {}) => ({
  ticketId: PAID.toUpperCase(),
  date: '2026-11-24',
  time: '12:41',
  totalCents: 1230,
  ...patch,
});
const food = { labels: [{ label: 'Hamburger', confidence: 0.92 }] };

/** Participation, « Mention reçue », puis passage de la tâche périodique à +25 h. */
async function settle(s: Setup, id: string) {
  const mention = await s.app.request(`/v1/admin/ambassador/entries/${id}/mention`, {
    method: 'POST',
    headers: await staff('manager@bella.test'),
    body: '{}',
  });
  expect(mention.status).toBe(200);
  s.at(25);
  return s.app.runAmbassador();
}
const points = async (s: Setup) => {
  const memberId = s.ambassador.entries[0]?.memberId ?? '';
  return (
    (await s.loyalty.getMember({ id: BELLA_ID, splash360Id: 'S360-DEMO-BELLA' }, memberId))
      ?.points ?? 0
  );
};

describe('ticket lu sur le téléphone (lot 30)', () => {
  it('enregistre les champs lus, à rapprocher des ventes, sans jamais recevoir de photo', async () => {
    const s = setup();
    const token = await join(s);
    const res = await enter(s, token, { ticketScan: scan(), photoOnDevice: food });
    expect(res.status).toBe(201);
    expect(ambassadorEntrySchema.parse(await res.json())).toMatchObject({
      ticketRef: PAID.toUpperCase(),
      ticketCheck: 'pending',
      photoVerdict: 'accepted',
      stage: 'pending',
    });
    expect(s.ambassador.entries[0]).toMatchObject({
      ticketId: PAID,
      ticketDate: '2026-11-24',
      ticketTime: '12:41',
      ticketTotalCents: 1230,
      needsReview: false,
    });
    expect(s.ambassador.history.map((h) => [h.type, h.actor])).toEqual([
      ['created', 'client'],
      ['ticket_read', 'téléphone'],
      ['photo_checked', 'téléphone'],
    ]);
    expect(s.ambassador.history[1]?.detail).toMatchObject({ source: 'téléphone' });
    expect(s.ambassador.history[2]?.detail).toMatchObject({
      verdict: 'accepted',
      reason: 'Reconnue sur le téléphone : Hamburger (92 %)',
    });
  });

  it('vente encaissée retrouvée : achat vérifié, points crédités', async () => {
    const s = setup();
    const token = await join(s);
    const res = await enter(s, token, { ticketScan: scan(), photoOnDevice: food });
    const before = await points(s);
    const r = await settle(s, ambassadorEntrySchema.parse(await res.json()).id);
    expect(r.tickets.verified).toBe(1);
    expect(r.credited).toBe(1);
    expect((await points(s)) - before).toBe(50);
  });

  it('identifiant inventé : introuvable, à vérifier, aucun point', async () => {
    const s = setup();
    const token = await join(s);
    const res = await enter(s, token, {
      ticketScan: scan({ ticketId: FORGED, totalCents: 99_000 }),
      photoOnDevice: food,
    });
    expect(res.status).toBe(201);
    const before = await points(s);
    const id = ambassadorEntrySchema.parse(await res.json()).id;
    // Journée du 24/11 terminée et lue en entier : la vente n'y est pas.
    const r = await settle(s, id);
    expect(r.tickets.notFound).toBe(1);
    expect(r.credited).toBe(0);
    s.at(72);
    expect((await s.app.runAmbassador()).credited).toBe(0);
    expect((await points(s)) - before).toBe(0);
    expect(s.ambassador.entries[0]).toMatchObject({ ticketCheck: 'not_found', needsReview: true });
  });

  it('commande annulée en caisse : participation refusée', async () => {
    const s = setup('deleted');
    const token = await join(s);
    const res = await enter(s, token, { ticketScan: scan() });
    const r = await settle(s, ambassadorEntrySchema.parse(await res.json()).id);
    expect(r.tickets.unpaid).toBe(1);
    expect(r.credited).toBe(0);
    expect(s.ambassador.entries[0]?.status).toBe('rejected');
  });

  it('contrôle les champs envoyés : date impossible, future ou trop ancienne, format', async () => {
    const s = setup();
    const token = await join(s);
    const impossible = await enter(s, token, { ticketScan: scan({ date: '2026-02-30' }) });
    expect(impossible.status).toBe(400);
    expect(await errorOf(impossible)).toContain('Date du ticket');
    const future = await enter(s, token, { ticketScan: scan({ date: '2026-11-26' }) });
    expect(await errorOf(future)).toContain('futur');
    const old = await enter(s, token, { ticketScan: scan({ date: '2026-11-16' }) });
    expect(await errorOf(old)).toContain('plus de 7 jours');
    for (const bad of [
      scan({ ticketId: 'T2611-C1907-00457' }),
      scan({ time: '7h' }),
      scan({ totalCents: -5 }),
    ])
      expect((await enter(s, token, { ticketScan: bad })).status).toBe(400);
    expect(s.ambassador.entries).toHaveLength(0);
  });

  it('un ticket ne sert qu’une fois, quel que soit le moyen', async () => {
    const s = setup();
    const token = await join(s);
    expect((await enter(s, token, { ticketScan: scan() })).status).toBe(201);
    const other = await join(s, 'autre@example.fr');
    expect((await enter(s, other, { ticketScan: scan({ ticketId: PAID }) })).status).toBe(409);
    expect((await enter(s, other, { ticketRef: 'XYZ', ticketQr: PAID })).status).toBe(409);
    expect(
      (await enter(s, other, { ticketRef: PAID.toUpperCase(), ticketTotalCents: 1230 })).status,
    ).toBe(409);
  });
});

describe('ticket illisible sur le téléphone : saisi à la main (lot 30)', () => {
  it('numéro et total tapés : à vérifier par l’équipe, jamais crédité automatiquement', async () => {
    const s = setup();
    const token = await join(s);
    const res = await enter(s, token, {
      ticketRef: 'T2611-C1907-00457',
      ticketTotalCents: 1230,
      photoOnDevice: food,
    });
    expect(res.status).toBe(201);
    const before = await points(s);
    // Client : « non vérifié », étape « à vérifier » (les versions installées ne connaissent pas
    // l'état `manual`).
    const dto = ambassadorEntrySchema.parse(await res.json());
    expect(dto).toMatchObject({ ticketCheck: 'unverified', stage: 'to_review' });
    expect(s.ambassador.entries[0]).toMatchObject({
      ticketCheck: 'manual',
      ticketId: null,
      ticketTotalCents: 1230,
      needsReview: true,
    });
    expect(s.ambassador.history[0]?.detail).toMatchObject({ ticket: 'saisi', totalCents: 1230 });

    const r = await settle(s, dto.id);
    expect(r.credited).toBe(0);
    s.at(96);
    expect((await s.app.runAmbassador()).credited).toBe(0);
    expect((await points(s)) - before).toBe(0);

    // Back-office : état « saisi à la main » et total tapé ; seul le gérant valide.
    const admin = await s.app.request('/v1/admin/ambassador/entries', {
      headers: await staff('manager@bella.test'),
    });
    expect(adminAmbassadorEntriesSchema.parse(await admin.json()).entries[0]).toMatchObject({
      ticketCheck: 'manual',
      ticketTotalCents: 1230,
      needsReview: true,
    });
    const validate = await s.app.request(`/v1/admin/ambassador/entries/${dto.id}/validate`, {
      method: 'POST',
      headers: await staff('gerant@bella.test'),
      body: '{}',
    });
    expect(validate.status).toBe(200);
    expect((await points(s)) - before).toBe(50);
  });

  it('identifiant de vente tapé avec le total : vérifié comme un QR de borne', async () => {
    const s = setup();
    const token = await join(s);
    const res = await enter(s, token, { ticketRef: PAID, ticketTotalCents: 1230 });
    expect(ambassadorEntrySchema.parse(await res.json())).toMatchObject({
      ticketRef: PAID.toUpperCase(),
      ticketCheck: 'pending',
    });
    expect(s.ambassador.entries[0]).toMatchObject({
      ticketId: PAID,
      ticketDate: null,
      ticketTotalCents: 1230,
    });
    expect(s.ambassador.history[1]).toMatchObject({
      type: 'ticket_read',
      actor: 'client',
      detail: { source: 'saisie' },
    });
  });

  it('numéro tapé sans total (versions 1.2.x) : inchangé, « non vérifié »', async () => {
    const s = setup();
    const token = await join(s);
    const res = await enter(s, token, { ticketRef: 'BB4001' });
    expect(ambassadorEntrySchema.parse(await res.json()).ticketCheck).toBe('unverified');
    expect(s.ambassador.entries[0]).toMatchObject({ ticketCheck: 'unverified', needsReview: true });
  });
});

describe('photo reconnue sur le téléphone (lot 30)', () => {
  it('étiquettes sans nourriture : à vérifier par l’équipe, jamais refusée sur ce seul motif', async () => {
    const s = setup();
    const token = await join(s);
    const res = await enter(s, token, {
      ticketScan: scan(),
      photoOnDevice: { labels: [{ label: 'Eiffel tower', confidence: 0.97 }] },
    });
    expect(res.status).toBe(201);
    expect(ambassadorEntrySchema.parse(await res.json())).toMatchObject({
      photoVerdict: 'doubtful',
      stage: 'to_review',
    });
  });

  it('contrôle de nouveau les étiquettes avec la règle de l’application', () => {
    expect(
      photoFromDevice([
        { label: 'Pizza', confidence: 0.81 },
        { label: 'Food', confidence: 0.95 },
      ]),
    ).toEqual({
      verdict: 'accepted',
      reason: 'Reconnue sur le téléphone : Food (95 %), Pizza (81 %)',
      analyzer: 'téléphone',
    });
    expect(photoFromDevice([{ label: 'Food', confidence: 0.3 }])).toMatchObject({
      verdict: 'doubtful',
      reason: 'Photo à vérifier : reconnue sur le téléphone sans nourriture (Food (30 %))',
    });
  });
});
