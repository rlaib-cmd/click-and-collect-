import { adminRestaurantSchema, geocodeResultsSchema } from '@splash360/contracts';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import {
  BELLA_ID,
  BELLA_RESTO,
  GREEN_ID,
  GREEN_RESTO,
  sessionToken,
  testSetup,
} from '../test-fixtures';

const listSchema = z.object({ restaurants: z.array(adminRestaurantSchema) });

async function as(email: string, tenantId?: string) {
  return {
    Authorization: `Bearer ${await sessionToken(email)}`,
    'Content-Type': 'application/json',
    ...(tenantId ? { 'X-Tenant-Id': tenantId } : {}),
  };
}

const NEW = {
  name: 'Bella Oberkampf',
  addressLine: '10 rue Oberkampf',
  postalCode: '75011',
  city: 'Paris',
  latitude: 48.864,
  longitude: 2.373,
  splash360Id: 'S360-R-BELLA-2',
};

describe('fiches restaurant (lot 27)', () => {
  it('le super-administrateur crée un restaurant pour l’enseigne choisie, journalisé', async () => {
    const setup = testSetup();
    const headers = await as('admin@splash360.test', BELLA_ID);
    const res = await setup.app.request('/v1/admin/restaurants', {
      method: 'POST',
      headers,
      body: JSON.stringify(NEW),
    });
    expect(res.status).toBe(201);
    const created = adminRestaurantSchema.parse(await res.json());
    expect(created).toMatchObject({ ...NEW, status: 'active', stripeAccountId: null });
    expect(setup.admin.audit.at(-1)).toMatchObject({
      tenantId: BELLA_ID,
      action: 'restaurant.create',
      target: created.id,
    });
    const list = listSchema.parse(
      await (await setup.app.request('/v1/admin/restaurants', { headers })).json(),
    );
    expect(list.restaurants.map((r) => r.name)).toContain('Bella Oberkampf');
    // Visible dans l'application client (liste des restaurants de l'enseigne).
    const pub = (await (await setup.app.request('/v1/tenants/bella/restaurants')).json()) as {
      restaurants: { name: string; latitude: number }[];
    };
    expect(pub.restaurants.find((r) => r.name === 'Bella Oberkampf')?.latitude).toBe(48.864);
  });

  it('refuse la création au propriétaire, un identifiant Splash360 en double, une position incomplète', async () => {
    const setup = testSetup();
    const owner = await as('gerant@bella.test');
    expect(
      (
        await setup.app.request('/v1/admin/restaurants', {
          method: 'POST',
          headers: owner,
          body: JSON.stringify(NEW),
        })
      ).status,
    ).toBe(403);
    const admin = await as('admin@splash360.test', BELLA_ID);
    const dup = await setup.app.request('/v1/admin/restaurants', {
      method: 'POST',
      headers: admin,
      body: JSON.stringify({ ...NEW, splash360Id: 'S360-R-BELLA-1' }),
    });
    expect(dup.status).toBe(409);
    for (const bad of [
      { ...NEW, latitude: 91 },
      { ...NEW, longitude: null },
      { ...NEW, postalCode: '7501' },
      { ...NEW, name: ' ' },
    ]) {
      const r = await setup.app.request('/v1/admin/restaurants', {
        method: 'POST',
        headers: admin,
        body: JSON.stringify(bad),
      });
      expect(r.status).toBe(400);
    }
  });

  it('le propriétaire modifie nom, adresse et position, pas l’identifiant Splash360 ni le statut', async () => {
    const setup = testSetup();
    const owner = await as('gerant@bella.test');
    const res = await setup.app.request(`/v1/admin/restaurants/${BELLA_RESTO}`, {
      method: 'PATCH',
      headers: owner,
      body: JSON.stringify({
        name: 'Bella Bastille (rue de Lappe)',
        addressLine: '20 rue de Lappe',
        latitude: 48.8536,
        longitude: 2.3721,
      }),
    });
    expect(res.status).toBe(200);
    expect(adminRestaurantSchema.parse(await res.json())).toMatchObject({
      name: 'Bella Bastille (rue de Lappe)',
      addressLine: '20 rue de Lappe',
      latitude: 48.8536,
      longitude: 2.3721,
      splash360Id: 'S360-R-BELLA-1',
    });
    expect(setup.admin.audit.at(-1)).toMatchObject({
      action: 'restaurant.update',
      target: BELLA_RESTO,
      detail: {
        changes: {
          name: { from: 'Bella Bastille', to: 'Bella Bastille (rue de Lappe)' },
          latitude: { from: 48.8553, to: 48.8536 },
        },
      },
    });
    for (const forbidden of [{ splash360Id: 'AUTRE' }, { status: 'closed' }]) {
      const r = await setup.app.request(`/v1/admin/restaurants/${BELLA_RESTO}`, {
        method: 'PATCH',
        headers: owner,
        body: JSON.stringify(forbidden),
      });
      expect(r.status).toBe(403);
    }
    // Équipier : aucun droit sur la fiche.
    const staff = await as('equipe@bella.test');
    const r = await setup.app.request(`/v1/admin/restaurants/${BELLA_RESTO}`, {
      method: 'PATCH',
      headers: staff,
      body: JSON.stringify({ name: 'X' }),
    });
    expect(r.status).toBe(403);
  });

  it('n’atteint jamais le restaurant d’une autre enseigne', async () => {
    const setup = testSetup();
    const owner = await as('gerant@bella.test');
    const r = await setup.app.request(`/v1/admin/restaurants/${GREEN_RESTO}`, {
      method: 'PATCH',
      headers: owner,
      body: JSON.stringify({ name: 'Piraté' }),
    });
    expect(r.status).toBe(404);
    const admin = await as('admin@splash360.test', BELLA_ID);
    expect(
      (
        await setup.app.request(`/v1/admin/restaurants/${GREEN_RESTO}`, {
          method: 'DELETE',
          headers: admin,
        })
      ).status,
    ).toBe(404);
    const green = listSchema.parse(
      await (
        await setup.app.request('/v1/admin/restaurants', {
          headers: await as('gerant@greenbowl.test'),
        })
      ).json(),
    );
    expect(green.restaurants.map((x) => x.name)).toEqual(['Green Bowl Opéra']);
    expect(GREEN_ID).toBeTruthy();
  });

  it('le super-administrateur ferme puis rouvre un restaurant, et change son identifiant', async () => {
    const setup = testSetup();
    const admin = await as('admin@splash360.test', BELLA_ID);
    const patch = (body: unknown) =>
      setup.app.request(`/v1/admin/restaurants/${BELLA_RESTO}`, {
        method: 'PATCH',
        headers: admin,
        body: JSON.stringify(body),
      });
    expect((await patch({ status: 'closed' })).status).toBe(200);
    expect(setup.admin.audit.at(-1)?.action).toBe('restaurant.close');
    const open = listSchema.parse(
      await (await setup.app.request('/v1/admin/restaurants', { headers: admin })).json(),
    );
    expect(open.restaurants).toHaveLength(0);
    const all = listSchema.parse(
      await (await setup.app.request('/v1/admin/restaurants?all=1', { headers: admin })).json(),
    );
    expect(all.restaurants[0]?.status).toBe('closed');
    expect((await patch({ status: 'active', splash360Id: 'S360-R-BELLA-9' })).status).toBe(200);
    expect(setup.admin.audit.at(-1)).toMatchObject({
      action: 'restaurant.reopen',
      detail: { changes: { splash360Id: { from: 'S360-R-BELLA-1', to: 'S360-R-BELLA-9' } } },
    });
  });

  it('supprime un restaurant sans commande, refuse s’il en a', async () => {
    const setup = testSetup();
    const admin = await as('admin@splash360.test', BELLA_ID);
    const created = adminRestaurantSchema.parse(
      await (
        await setup.app.request('/v1/admin/restaurants', {
          method: 'POST',
          headers: admin,
          body: JSON.stringify(NEW),
        })
      ).json(),
    );
    const del = await setup.app.request(`/v1/admin/restaurants/${created.id}`, {
      method: 'DELETE',
      headers: admin,
    });
    expect(del.status).toBe(204);
    expect(setup.admin.audit.at(-1)).toMatchObject({ action: 'restaurant.delete' });
    // Bella Bastille a une commande : on la ferme plutôt.
    await setup.app.request('/v1/tenants/bella/orders', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        restaurantId: BELLA_RESTO,
        mode: 'pickup',
        address: null,
        requestedTime: { kind: 'scheduled', at: '2026-11-24T11:00:00.000Z' },
        lines: [{ productId: 'p-tiramisu', quantity: 2, optionIds: [] }],
        customer: {
          name: 'Camille Martin',
          email: 'camille@example.fr',
          phone: '0612345678',
          marketingConsent: false,
        },
        idempotencyKey: 'cle-resto-000000000001',
        acceptedTerms: true,
      }),
    });
    expect(setup.backend.orders.length).toBeGreaterThan(0);
    const refused = await setup.app.request(`/v1/admin/restaurants/${BELLA_RESTO}`, {
      method: 'DELETE',
      headers: admin,
    });
    expect(refused.status).toBe(409);
    expect(
      (
        await setup.app.request(`/v1/admin/restaurants/${BELLA_RESTO}`, {
          method: 'DELETE',
          headers: await as('gerant@bella.test'),
        })
      ).status,
    ).toBe(403);
  });

  it('trouve la position depuis l’adresse (géocodeur du serveur)', async () => {
    const setup = testSetup();
    const owner = await as('gerant@bella.test');
    const res = await setup.app.request(
      `/v1/admin/geocode?q=${encodeURIComponent('20 rue de la Roquette Paris')}`,
      { headers: owner },
    );
    expect(res.status).toBe(200);
    const { results } = geocodeResultsSchema.parse(await res.json());
    expect(results[0]).toMatchObject({ postalCode: '75011', latitude: 48.8545 });
    const short = await setup.app.request('/v1/admin/geocode?q=ab', { headers: owner });
    expect(short.status).toBe(400);
    const staff = await setup.app.request('/v1/admin/geocode?q=rue', {
      headers: await as('equipe@bella.test'),
    });
    expect(staff.status).toBe(403);
  });
});
