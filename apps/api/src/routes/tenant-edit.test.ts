import { tenantSummarySchema } from '@splash360/contracts';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { dashboardSchema, placedOrderSchema } from '@splash360/contracts';
import { BELLA_ID, BELLA_RESTO, sessionToken, testSetup } from '../test-fixtures';

async function as(email: string) {
  return {
    Authorization: `Bearer ${await sessionToken(email)}`,
    'Content-Type': 'application/json',
  };
}

const listSchema = z.object({ tenants: z.array(tenantSummarySchema) });

describe('modification d’une enseigne par Splash360 (lot 27)', () => {
  it('change le nom et l’identifiant Splash360, journalisé', async () => {
    const setup = testSetup();
    const headers = await as('admin@splash360.test');
    const res = await setup.app.request(`/v1/admin/tenants/${BELLA_ID}`, {
      method: 'PATCH',
      headers,
      body: JSON.stringify({ name: 'Pizzeria Bella Paris', splash360Id: 'S360-BELLA-2' }),
    });
    expect(res.status).toBe(204);
    const list = listSchema.parse(
      await (await setup.app.request('/v1/admin/tenants', { headers })).json(),
    );
    expect(list.tenants.find((t) => t.id === BELLA_ID)).toMatchObject({
      name: 'Pizzeria Bella Paris',
      splash360Id: 'S360-BELLA-2',
    });
    expect(setup.admin.audit.at(-1)).toMatchObject({
      action: 'tenant.update',
      detail: { name: 'Pizzeria Bella Paris', splash360Id: 'S360-BELLA-2' },
    });
  });

  it('refuse un identifiant déjà pris, un nom trop court, et le propriétaire de l’enseigne', async () => {
    const setup = testSetup();
    const headers = await as('admin@splash360.test');
    const patch = (body: unknown, h: Record<string, string> = headers) =>
      setup.app.request(`/v1/admin/tenants/${BELLA_ID}`, {
        method: 'PATCH',
        headers: h,
        body: JSON.stringify(body),
      });
    expect((await patch({ splash360Id: 'S360-DEMO-GREEN' })).status).toBe(409);
    expect((await patch({ name: 'B' })).status).toBe(400);
    expect((await patch({ name: 'Autre nom' }, await as('gerant@bella.test'))).status).toBe(403);
  });
});

describe('tableau de bord par restaurant (lot 27)', () => {
  it('filtre par restaurant de l’enseigne', async () => {
    const setup = testSetup();
    const json = { 'Content-Type': 'application/json' };
    const placed = await setup.app.request('/v1/tenants/bella/orders', {
      method: 'POST',
      headers: json,
      body: JSON.stringify({
        restaurantId: BELLA_RESTO,
        mode: 'pickup',
        address: null,
        requestedTime: { kind: 'scheduled', at: '2026-11-24T11:00:00.000Z' },
        lines: [{ productId: 'p-tiramisu', quantity: 2, optionIds: [] }],
        customer: {
          name: 'Camille',
          email: 'camille@example.fr',
          phone: '0612345678',
          marketingConsent: false,
        },
        idempotencyKey: 'cle-dashboard-000000001',
        acceptedTerms: true,
      }),
    });
    const order = placedOrderSchema.parse(await placed.json());
    await setup.app.request(`/v1/tenants/bella/orders/${order.orderId}/payment`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${order.accessToken}` },
    });
    await setup.app.request('/v1/webhooks/stripe', {
      method: 'POST',
      headers: { 'stripe-signature': 'whsec_test' },
      body: JSON.stringify({
        type: 'payment_succeeded',
        paymentIntentId: 'pi_fake_1',
        amountCents: 1300,
        currency: 'eur',
      }),
    });
    const headers = await as('gerant@bella.test');
    const read = async (query: string) =>
      dashboardSchema.parse(
        await (
          await setup.app.request(`/v1/admin/dashboard?from=2026-11-01&to=2026-11-30${query}`, {
            headers,
          })
        ).json(),
      );
    expect((await read('')).orders).toBe(1);
    expect((await read(`&restaurantId=${BELLA_RESTO}`)).orders).toBe(1);
    expect((await read('&restaurantId=10000000-0000-4000-8000-000000000002')).orders).toBe(0);
    const bad = await setup.app.request(
      '/v1/admin/dashboard?from=2026-11-01&to=2026-11-30&restaurantId=pas-un-uuid',
      { headers },
    );
    expect(bad.status).toBe(400);
  });
});
