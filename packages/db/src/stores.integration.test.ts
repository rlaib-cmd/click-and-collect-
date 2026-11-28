import { afterAll, describe, expect, it } from 'vitest';
import { createSql } from './client';
import { createPostgresRestaurantStore } from './restaurants';
import { createPostgresTenantStore } from './tenants';

/**
 * Tests d'intégration : nécessitent DATABASE_URL pointant sur une base migrée
 * et chargée avec supabase/seed.sql (fait par la CI).
 */
const url = process.env.DATABASE_URL;

describe.skipIf(!url)('TenantStore Postgres', () => {
  const sql = createSql(url ?? '', { max: 2 });
  const store = createPostgresTenantStore(sql);
  afterAll(() => sql.end());

  it('lit une enseigne et son thème par sous-domaine', async () => {
    const bella = await store.findBySubdomain('bella');
    expect(bella).toMatchObject({
      name: 'Pizzeria Bella',
      status: 'active',
      theme: { primaryColor: '#C8102E', mode: 'light' },
    });
  });

  it('renvoie le statut suspendu et un thème absent', async () => {
    expect(await store.findBySubdomain('suspendue')).toMatchObject({
      status: 'suspended',
      theme: null,
    });
  });

  it('renvoie null pour une enseigne inconnue', async () => {
    expect(await store.findBySubdomain('inconnue')).toBeNull();
  });
});

describe.skipIf(!url)('RestaurantStore Postgres', () => {
  const sql = createSql(url ?? '', { max: 2 });
  const store = createPostgresRestaurantStore(sql);
  afterAll(() => sql.end());

  const BELLA = '00000000-0000-4000-8000-000000000001';
  const GREEN = '00000000-0000-4000-8000-000000000002';

  it('liste les restaurants d’une enseigne', async () => {
    const list = await store.listByTenant(BELLA);
    expect(list.map((r) => r.name)).toEqual(['Bella Bastille']);
  });

  it("ne trouve pas le restaurant d'une autre enseigne", async () => {
    const [bella] = await store.listByTenant(BELLA);
    expect(await store.findById(BELLA, bella?.id ?? '')).toMatchObject({ name: 'Bella Bastille' });
    expect(await store.findById(GREEN, bella?.id ?? '')).toBeNull();
    expect(await store.findById(BELLA, 'pas-un-uuid')).toBeNull();
  });
});

describe.skipIf(!url)('RestaurantStore Postgres : fiches (lot 27)', () => {
  const sql = createSql(url ?? '', { max: 2 });
  const store = createPostgresRestaurantStore(sql);
  const TENANT = '00000000-0000-4000-8000-0000000002f7';
  const OTHER = '00000000-0000-4000-8000-000000000001';
  const input = {
    name: 'Essai Lot 27',
    addressLine: '1 rue de Rivoli',
    postalCode: '75004',
    city: 'Paris',
    latitude: 48.8556,
    longitude: 2.3601,
    splash360Id: 'S360-R-LOT27-1',
    status: 'active' as const,
  };
  afterAll(async () => {
    await sql`delete from public.orders where tenant_id = ${TENANT}`;
    await sql`delete from public.tenants where id = ${TENANT}`;
    await sql.end();
  });

  it('crée, modifie, ferme et supprime un restaurant, sans toucher une autre enseigne', async () => {
    await sql`insert into public.tenants (id, name, subdomain, splash360_id)
              values (${TENANT}, 'Lot 27', 'essai-lot27', 'S360-LOT27') on conflict do nothing`;
    const created = await store.create(TENANT, input);
    if (created === 'conflict') throw new Error('conflit inattendu');
    expect(created).toMatchObject({ ...input, tenantId: TENANT, stripeAccountId: null });
    const [settings] = await sql<{ prep_minutes: number }[]>`
      select prep_minutes from public.restaurant_settings where restaurant_id = ${created.id}`;
    expect(settings?.prep_minutes).toBe(20);
    expect(await store.create(TENANT, input)).toBe('conflict');

    expect(await store.update(OTHER, created.id, { name: 'Piraté' })).toBe('not_found');
    const moved = await store.update(TENANT, created.id, {
      name: 'Essai déplacé',
      latitude: 48.86,
      longitude: 2.35,
    });
    expect(moved).toMatchObject({
      name: 'Essai déplacé',
      latitude: 48.86,
      longitude: 2.35,
      addressLine: '1 rue de Rivoli',
    });
    const cleared = await store.update(TENANT, created.id, { latitude: null, longitude: null });
    expect(cleared).toMatchObject({ latitude: null, longitude: null, name: 'Essai déplacé' });

    await store.update(TENANT, created.id, { status: 'closed' });
    expect((await store.listByTenant(TENANT)).map((r) => r.id)).not.toContain(created.id);
    expect((await store.listByTenant(TENANT, { includeClosed: true })).map((r) => r.id)).toContain(
      created.id,
    );

    expect(await store.remove(OTHER, created.id)).toBe('not_found');
    expect(await store.remove(TENANT, created.id)).toBe('deleted');
    expect(await store.findById(TENANT, created.id)).toBeNull();
  });

  it('refuse de supprimer un restaurant qui a des commandes', async () => {
    await sql`insert into public.tenants (id, name, subdomain, splash360_id)
              values (${TENANT}, 'Lot 27', 'essai-lot27', 'S360-LOT27') on conflict do nothing`;
    const created = await store.create(TENANT, { ...input, splash360Id: 'S360-R-LOT27-2' });
    if (created === 'conflict') throw new Error('conflit inattendu');
    const [customer] = await sql<{ id: string }[]>`
      insert into public.customers (tenant_id, name, email, phone)
      values (${TENANT}, 'Client lot 27', 'lot27@example.fr', '0600000027') returning id`;
    await sql`insert into public.orders (tenant_id, restaurant_id, customer_id, number, mode, status,
                estimated_at, subtotal_cents, delivery_fee_cents, service_fee_cents, total_cents,
                idempotency_key)
              values (${TENANT}, ${created.id}, ${customer?.id ?? null}, 1, 'pickup', 'completed', now(),
                1000, 0, 0, 1000, 'lot27-commande-1')`;
    expect(await store.remove(TENANT, created.id)).toBe('has_orders');
    expect(await store.findById(TENANT, created.id)).not.toBeNull();
  });
});
