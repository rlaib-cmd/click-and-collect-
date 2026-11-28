import { afterAll, describe, expect, it } from 'vitest';
import { createPostgresAdminStore } from './admin';
import { createSql } from './client';
import { createPostgresPromoStore } from './promos';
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

  it('masquer un produit sans rang garde son rang et sa mise en avant', async () => {
    const admin = createPostgresAdminStore(sql);
    await sql`insert into public.tenants (id, name, subdomain, splash360_id)
              values (${TENANT}, 'Lot 27', 'essai-lot27', 'S360-LOT27') on conflict do nothing`;
    const resto = await store.create(TENANT, { ...input, splash360Id: 'S360-R-LOT27-4' });
    if (resto === 'conflict') throw new Error('conflit inattendu');
    const item = { kind: 'product' as const, itemId: 'p-lot27' };
    await admin.setMenuOverride(TENANT, resto.id, {
      ...item,
      hidden: false,
      position: 4,
      featured: true,
    });
    await admin.setMenuOverride(TENANT, resto.id, { ...item, hidden: true });
    expect(await admin.listMenuOverrides(TENANT, resto.id)).toEqual([
      { ...item, hidden: true, position: 4, featured: true },
    ]);
    await admin.setMenuOverride(TENANT, resto.id, { ...item, hidden: true, position: null });
    expect((await admin.listMenuOverrides(TENANT, resto.id))[0]?.position).toBeNull();
  });

  it('modifie le nom et l’identifiant Splash360 d’une enseigne ; refuse un identifiant pris', async () => {
    const admin = createPostgresAdminStore(sql);
    await sql`insert into public.tenants (id, name, subdomain, splash360_id)
              values (${TENANT}, 'Lot 27', 'essai-lot27', 'S360-LOT27') on conflict do nothing`;
    const [other] = await sql<{ splash360_id: string }[]>`
      select splash360_id from public.tenants where id = ${OTHER}`;
    expect(await admin.updateTenant(TENANT, { splash360Id: other?.splash360_id ?? '' })).toBe(
      'conflict',
    );
    expect(
      await admin.updateTenant(TENANT, { name: 'Lot 27 renommé', splash360Id: 'S360-LOT27-B' }),
    ).toBe(true);
    const [row] = await sql<{ name: string; splash360_id: string }[]>`
      select name, splash360_id from public.tenants where id = ${TENANT}`;
    expect(row).toEqual({ name: 'Lot 27 renommé', splash360_id: 'S360-LOT27-B' });
    await admin.updateTenant(TENANT, { name: 'Lot 27', splash360Id: 'S360-LOT27' });
  });

  it('codes promo : modification atomique et suppression d’un code jamais utilisé', async () => {
    const promos = createPostgresPromoStore(sql);
    await sql`insert into public.tenants (id, name, subdomain, splash360_id)
              values (${TENANT}, 'Lot 27', 'essai-lot27', 'S360-LOT27') on conflict do nothing`;
    const promo = {
      code: 'LOT27',
      kind: 'percent' as const,
      value: 10,
      minSubtotalCents: 0,
      startsAt: null,
      endsAt: null,
      maxUses: 5,
      active: true,
    };
    const created = await promos.createPromo(TENANT, promo);
    if (created === 'conflict') throw new Error('conflit inattendu');
    const { code: _c, active: _a, ...fields } = promo;
    expect(await promos.updatePromo(OTHER, created.id, fields)).toBe('not_found');
    expect(await promos.updatePromo(TENANT, created.id, { ...fields, value: 20 })).toBe('ok');
    const resto = await store.create(TENANT, { ...input, splash360Id: 'S360-R-LOT27-5' });
    if (resto === 'conflict') throw new Error('conflit inattendu');
    const [customer] = await sql<{ id: string }[]>`
      insert into public.customers (tenant_id, name, email, phone)
      values (${TENANT}, 'Client promo', 'promo.lot27@example.fr', '0600002727') returning id`;
    const [order] = await sql<{ id: string }[]>`
      insert into public.orders (tenant_id, restaurant_id, customer_id, number, mode, status,
        estimated_at, subtotal_cents, delivery_fee_cents, service_fee_cents, total_cents, idempotency_key)
      values (${TENANT}, ${resto.id}, ${customer?.id ?? null}, 2799, 'pickup', 'paid', now(),
        1000, 0, 0, 1000, 'lot27-promo-1') returning id`;
    await sql`insert into public.promo_redemptions (tenant_id, promo_code_id, order_id, contact_key)
              values (${TENANT}, ${created.id}, ${order?.id ?? null}, 'promo.lot27@example.fr')`;
    // Utilisé : remise figée, plafond jamais sous les utilisations ; dates et minimum modifiables.
    expect(await promos.updatePromo(TENANT, created.id, { ...fields, value: 30 })).toBe('used');
    expect(
      await promos.updatePromo(TENANT, created.id, { ...fields, value: 20, maxUses: null }),
    ).toBe('ok');
    expect(
      await promos.updatePromo(TENANT, created.id, { ...fields, value: 20, minSubtotalCents: 900 }),
    ).toBe('ok');
    expect(await promos.deletePromo(TENANT, created.id)).toBe('used');
    const unused = await promos.createPromo(TENANT, { ...promo, code: 'LOT27-BIS' });
    if (unused === 'conflict') throw new Error('conflit inattendu');
    expect(await promos.deletePromo(OTHER, unused.id)).toBe('not_found');
    expect(await promos.deletePromo(TENANT, unused.id)).toBe('deleted');
    const left = await promos.listPromos(TENANT);
    expect(left.map((p) => [p.code, p.value, p.minSubtotalCents, p.uses])).toEqual([
      ['LOT27', 20, 900, 1],
    ]);
  });

  it('historique des commandes : recherche, période, pages, sans autre enseigne', async () => {
    const admin = createPostgresAdminStore(sql);
    await sql`insert into public.tenants (id, name, subdomain, splash360_id)
              values (${TENANT}, 'Lot 27', 'essai-lot27', 'S360-LOT27') on conflict do nothing`;
    const resto = await store.create(TENANT, { ...input, splash360Id: 'S360-R-LOT27-3' });
    if (resto === 'conflict') throw new Error('conflit inattendu');
    const people = [
      ['Zoé Historique', 'zoe.lot27@example.fr', '+33 6 11 22 33 27'],
      ['Yann Historique', 'yann.lot27@example.fr', '0677889927'],
    ] as const;
    for (const [i, [name, email, phone]] of people.entries()) {
      const [customer] = await sql<{ id: string }[]>`
        insert into public.customers (tenant_id, name, email, phone)
        values (${TENANT}, ${name}, ${email}, ${phone}) returning id`;
      await sql`insert into public.orders (tenant_id, restaurant_id, customer_id, number, mode, status,
                  estimated_at, subtotal_cents, delivery_fee_cents, service_fee_cents, total_cents,
                  idempotency_key, created_at)
                values (${TENANT}, ${resto.id}, ${customer?.id ?? null}, ${2700 + i}, 'pickup',
                  ${i === 0 ? 'completed' : 'refunded'}, now(), 1000, 0, 0, 1000,
                  ${`lot27-historique-${i}`}, ${new Date(Date.UTC(2026, 10, 20 + i, 12))})`;
    }
    const list = (f: Partial<Parameters<typeof admin.listOrders>[1]>) =>
      admin.listOrders(TENANT, { limit: 10, sort: 'recent', restaurantId: resto.id, ...f });
    expect((await list({})).map((o) => o.number)).toEqual([2701, 2700]);
    expect((await list({ search: '2700' })).map((o) => o.number)).toEqual([2700]);
    expect((await list({ search: 'yann' })).map((o) => o.number)).toEqual([2701]);
    expect((await list({ search: '06 11 22 33 27' })).map((o) => o.number)).toEqual([2700]);
    expect((await list({ search: 'zoe.lot27@' })).map((o) => o.number)).toEqual([2700]);
    expect((await list({ search: '100%_' })).map((o) => o.number)).toEqual([]);
    expect((await list({ statuses: ['refunded'] })).map((o) => o.number)).toEqual([2701]);
    expect(
      (
        await list({
          from: new Date(Date.UTC(2026, 10, 21)),
          to: new Date(Date.UTC(2026, 10, 22)),
        })
      ).map((o) => o.number),
    ).toEqual([2701]);
    expect((await list({ limit: 1, offset: 1 })).map((o) => o.number)).toEqual([2700]);
    expect(
      await admin.listOrders(OTHER, { limit: 10, sort: 'recent', search: 'Historique' }),
    ).toEqual([]);
  });
});
