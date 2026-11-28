import { adminOrdersPageSchema, placedOrderSchema } from '@splash360/contracts';
import { describe, expect, it } from 'vitest';
import { BELLA_RESTO, GREEN_ID, sessionToken, testSetup } from '../test-fixtures';

const json = { 'Content-Type': 'application/json' };

async function as(email: string, tenantId?: string) {
  return {
    Authorization: `Bearer ${await sessionToken(email)}`,
    ...(tenantId ? { 'X-Tenant-Id': tenantId } : {}),
    ...json,
  };
}

const CUSTOMERS = [
  { name: 'Camille Martin', email: 'camille@example.fr', phone: '06 12 34 56 78' },
  { name: 'Louis Durand', email: 'louis@example.fr', phone: '0698765432' },
  { name: 'Inès Petit', email: null, phone: '+33 7 11 22 33 44' },
];

async function placeOrders(setup: ReturnType<typeof testSetup>) {
  const ids: string[] = [];
  for (const [i, customer] of CUSTOMERS.entries()) {
    const res = await setup.app.request('/v1/tenants/bella/orders', {
      method: 'POST',
      headers: json,
      body: JSON.stringify({
        restaurantId: BELLA_RESTO,
        mode: 'pickup',
        address: null,
        requestedTime: { kind: 'scheduled', at: `2026-11-24T1${i + 1}:00:00.000Z` },
        lines: [{ productId: 'p-tiramisu', quantity: 1, optionIds: [] }],
        customer: { ...customer, marketingConsent: false },
        idempotencyKey: `cle-historique-${i}-000000000`,
        acceptedTerms: true,
      }),
    });
    expect(res.status).toBe(201);
    ids.push(placedOrderSchema.parse(await res.json()).orderId);
  }
  return ids;
}

describe('historique des commandes (lot 27)', () => {
  it('cherche par numéro, nom, e-mail ou téléphone, plus récentes d’abord', async () => {
    const setup = testSetup();
    await placeOrders(setup);
    const headers = await as('gerant@bella.test');
    const get = async (query: string) => {
      const res = await setup.app.request(`/v1/admin/orders?sort=recent&${query}`, { headers });
      expect(res.status).toBe(200);
      return adminOrdersPageSchema.parse(await res.json());
    };
    const all = await get('');
    expect(all.orders.map((o) => o.customerName)).toEqual([
      'Inès Petit',
      'Louis Durand',
      'Camille Martin',
    ]);
    expect(all.hasMore).toBe(false);
    const number = all.orders[1]?.number ?? 0;
    expect((await get(`q=${number}`)).orders.map((o) => o.number)).toEqual([number]);
    expect((await get('q=durand')).orders.map((o) => o.customerName)).toEqual(['Louis Durand']);
    expect((await get('q=camille%40example')).orders).toHaveLength(1);
    // Téléphone saisi avec ou sans espaces, en 06… ou +33….
    expect((await get('q=0612345678')).orders.map((o) => o.customerName)).toEqual([
      'Camille Martin',
    ]);
    expect((await get('q=07%2011%2022')).orders.map((o) => o.customerName)).toEqual(['Inès Petit']);
    expect((await get('q=inconnu')).orders).toEqual([]);
  });

  it('filtre par statut, période et page ; refuse une période à l’envers', async () => {
    const setup = testSetup();
    await placeOrders(setup);
    const headers = await as('gerant@bella.test');
    const page = async (query: string) =>
      adminOrdersPageSchema.parse(
        await (
          await setup.app.request(`/v1/admin/orders?sort=recent&${query}`, { headers })
        ).json(),
      );
    expect((await page('status=pending_payment')).orders).toHaveLength(3);
    expect((await page('status=completed,cancelled,refunded')).orders).toHaveLength(0);
    // Commandes enregistrées aujourd'hui : comprises dans la journée de Paris.
    const today = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' });
    const shift = (days: number) =>
      new Date(Date.parse(`${today}T12:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
    expect((await page(`from=${today}&to=${today}`)).orders).toHaveLength(3);
    expect((await page(`from=${shift(1)}`)).orders).toHaveLength(0);
    expect((await page(`to=${shift(-1)}`)).orders).toHaveLength(0);
    expect((await page('page=1')).orders).toHaveLength(0);
    const bad = await setup.app.request(
      '/v1/admin/orders?sort=recent&from=2026-11-25&to=2026-11-24',
      { headers },
    );
    expect(bad.status).toBe(400);
  });

  it('n’affiche jamais les commandes d’une autre enseigne', async () => {
    const setup = testSetup();
    await placeOrders(setup);
    for (const headers of [
      await as('gerant@greenbowl.test'),
      await as('admin@splash360.test', GREEN_ID),
    ]) {
      const res = await setup.app.request('/v1/admin/orders?sort=recent&q=camille', { headers });
      expect(adminOrdersPageSchema.parse(await res.json()).orders).toEqual([]);
    }
  });
});
