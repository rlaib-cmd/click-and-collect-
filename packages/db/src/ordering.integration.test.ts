import { randomUUID } from 'node:crypto';
import { cents } from '@splash360/core';
import { afterAll, describe, expect, it } from 'vitest';
import { createSql } from './client';
import {
  createPostgresOrderReader,
  createPostgresOrderingStore,
  readOrderRewards,
  type NewOrder,
} from './ordering';
import { createPostgresPromoStore } from './promos';
import { createPostgresRestaurantStore } from './restaurants';

/** Nécessite DATABASE_URL sur une base migrée et chargée avec supabase/seed.sql. */
const url = process.env.DATABASE_URL;
const BELLA = '00000000-0000-4000-8000-000000000001';
const GREEN = '00000000-0000-4000-8000-000000000002';

describe.skipIf(!url)('OrderingStore Postgres', () => {
  const sql = createSql(url ?? '', { max: 10 });
  const store = createPostgresOrderingStore(sql);
  const restaurants = createPostgresRestaurantStore(sql);
  const reader = createPostgresOrderReader(sql);
  const run = `${Date.now()}`;
  afterAll(async () => {
    await sql`delete from public.orders where idempotency_key like ${`test-${run}-%`}`;
    await sql.end();
  });

  async function bellaId() {
    const [r] = await restaurants.listByTenant(BELLA);
    if (!r) throw new Error('Données de démo absentes');
    return r.id;
  }

  const newOrder = (
    restaurantId: string,
    key: string,
    slot: string,
    max: number | null,
  ): NewOrder => ({
    id: randomUUID(),
    tenantId: BELLA,
    restaurantId,
    customer: {
      name: 'Test',
      email: `test-${run}@example.fr`,
      phone: '0600000000',
      marketingConsent: false,
    },
    mode: 'pickup',
    requestedSlot: slot,
    estimatedAt: slot,
    deliveryAddress: null,
    deliveryZoneId: null,
    lines: [
      {
        productId: 'p-margherita',
        name: 'Margherita',
        quantity: 2,
        basePriceCents: cents(1050),
        options: [
          { optionId: 'opt-grande', groupId: 'grp-taille', name: 'Grande', priceCents: cents(400) },
        ],
        unitPriceCents: cents(1450),
        totalCents: cents(2900),
        note: null,
      },
    ],
    totals: {
      subtotalCents: cents(2900),
      deliveryFeeCents: cents(0),
      serviceFeeCents: cents(0),
      discountCents: cents(0),
      promoDiscountCents: cents(0),
      catalogDiscountCents: cents(0),
      catalogFeeCents: cents(0),
      totalCents: cents(2900),
    },
    idempotencyKey: `test-${run}-${key}`,
    applicationFeeCents: 0,
    accessTokenHash: 'empreinte',
    maxOrdersPerSlot: max,
  });

  it('paiement sur place : commande confirmée et envoyée en caisse dans la même transaction', async () => {
    const restaurantId = await bellaId();
    const slot = '2030-01-15T11:00:00.000Z';
    // Réservé aux membres : refusé par la base sans compte fidélité.
    await expect(
      store.createOrder({
        ...newOrder(restaurantId, 'sur-place-0', slot, null),
        paymentMethod: 'on_site',
      }),
    ).rejects.toThrow();
    const created = await store.createOrder({
      ...newOrder(restaurantId, 'sur-place-1', slot, null),
      paymentMethod: 'on_site',
      loyalty: { memberId: 'membre-test', rewards: [] },
    });
    if (!created.ok) throw new Error('commande refusée');
    expect(created.order.status).toBe('confirmed');
    const [row] = await sql<{ payment_method: string; dispatches: number }[]>`
      select o.payment_method, (select count(*)::int from public.pos_dispatches d where d.order_id = o.id) as dispatches
      from public.orders o where o.id = ${created.order.id}`;
    expect(row).toEqual({ payment_method: 'on_site', dispatches: 1 });
    // Une commande sur place ne peut jamais passer « payée ».
    await expect(
      sql`update public.orders set status = 'paid' where id = ${created.order.id}`,
    ).rejects.toThrow();
  });

  it('garde une option choisie deux fois et une option d’étape imbriquée (formule Splash360)', async () => {
    const restaurantId = await bellaId();
    const base = newOrder(restaurantId, 'formule', '2030-01-22T11:00:00.000Z', null);
    const sauce = {
      optionId: 'ing15412-typ2076',
      groupId: 'typ2076',
      name: 'Algérienne',
      priceCents: cents(50),
    };
    const created = await store.createOrder({
      ...base,
      lines: [
        {
          ...base.lines[0]!,
          options: [
            sauce,
            sauce,
            {
              optionId: 'ing15278-typ2079>ing15300-typ2081',
              groupId: 'ing15278-typ2079>typ2081',
              name: 'Salées',
              priceCents: cents(0),
            },
          ],
        },
      ],
    });
    if (!created.ok) throw new Error('commande refusée');
    const detail = await reader.getOrderDetail(BELLA, created.order.id);
    const ids = detail?.lines[0]?.options.map((o) => o.optionId) ?? [];
    expect([...ids].sort()).toEqual([
      'ing15278-typ2079>ing15300-typ2081',
      'ing15412-typ2076',
      'ing15412-typ2076',
    ]);
  });

  it('lit les réglages de commande du restaurant', async () => {
    const config = await store.getConfig(BELLA, await bellaId());
    expect(config).toMatchObject({
      pickupEnabled: true,
      deliveryEnabled: true,
      schedule: { slotStepMinutes: 15, maxOrdersPerSlot: 4, timezone: 'Europe/Paris' },
      fees: { deliveryMinimumCents: 1500, freeDeliveryThresholdCents: 3500 },
    });
    expect(config?.schedule.openingHours).toContainEqual({
      isoWeekday: 2,
      opens: '11:30',
      closes: '14:30',
    });
    expect(config?.zones).toHaveLength(2);
    expect(await store.getConfig(GREEN, await bellaId())).toBeNull();
  });

  it('enregistre la commande, ses lignes, options et historique ; rejoue la même clé', async () => {
    const id = await bellaId();
    const slot = '2030-01-08T11:00:00.000Z';
    const first = await store.createOrder(newOrder(id, 'a', slot, null));
    expect(first).toMatchObject({
      ok: true,
      replayed: false,
      order: { status: 'pending_payment', totalCents: 2900 },
    });
    const again = await store.createOrder(newOrder(id, 'a', slot, null));
    expect(again).toMatchObject({ ok: true, replayed: true });
    if (!first.ok || !again.ok) return;
    expect(again.order.id).toBe(first.order.id);

    const [row] = await sql<{ items: number; options: number; events: number }[]>`
      select (select count(*) from public.order_items where order_id = ${first.order.id})::int as items,
             (select count(*) from public.order_item_options o join public.order_items i on i.id = o.order_item_id
               where i.order_id = ${first.order.id})::int as options,
             (select count(*) from public.order_events where order_id = ${first.order.id})::int as events`;
    expect(row).toEqual({ items: 1, options: 1, events: 1 });
    expect(await store.slotLoad(id, new Date(slot), new Date(slot))).toEqual({ [slot]: 1 });
  });

  it('ne survend pas un créneau sous commandes simultanées', async () => {
    const id = await bellaId();
    const slot = '2030-01-09T11:00:00.000Z';
    const results = await Promise.all(
      Array.from({ length: 6 }, (_, i) => store.createOrder(newOrder(id, `c${i}`, slot, 2))),
    );
    expect(results.filter((r) => r.ok)).toHaveLength(2);
    expect(results.filter((r) => !r.ok)).toHaveLength(4);
  });

  it('ne laisse pas deux commandes simultanées prendre le même cadeau (audit du 25/11)', async () => {
    const restaurantId = await bellaId();
    const slot = '2030-01-17T11:00:00.000Z';
    const memberId = `membre-course-${run}`;
    const withReward = (key: string): NewOrder => {
      const base = newOrder(restaurantId, key, slot, null);
      return {
        ...base,
        totals: { ...base.totals, discountCents: cents(1050), totalCents: cents(1850) },
        paymentMethod: 'on_site',
        // 1 000 points : un seul cadeau à 900 possible.
        loyalty: {
          memberId,
          balance: 1000,
          rewards: [
            {
              rewardId: 'rw-pizza',
              name: 'Pizza',
              productId: 'p-margherita',
              costPoints: 900,
              discountCents: 1050,
            },
          ],
        },
      };
    };
    const results = await Promise.all([
      store.createOrder(withReward('course-a')),
      store.createOrder(withReward('course-b')),
    ]);
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(results.find((r) => !r.ok)).toEqual({ ok: false, error: 'insufficient_points' });
  });

  it('refuse de rejouer une clé d’idempotence pour un autre client', async () => {
    const restaurantId = await bellaId();
    const first = newOrder(restaurantId, 'cle-partagee', '2030-01-18T11:00:00.000Z', null);
    expect((await store.createOrder(first)).ok).toBe(true);
    const other: NewOrder = {
      ...first,
      customer: { ...first.customer, email: `autre-${run}@example.fr`, phone: '0699999999' },
    };
    expect(await store.createOrder(other)).toEqual({ ok: false, error: 'idempotency_conflict' });
  });

  it('réservations de points : commandes avec cadeau non réglées, hors rejeu de la même clé', async () => {
    const restaurantId = await bellaId();
    const slot = '2030-01-16T11:00:00.000Z';
    const memberId = `membre-${run}`;
    const withReward = (key: string): NewOrder => {
      const base = newOrder(restaurantId, key, slot, null);
      return {
        ...base,
        totals: { ...base.totals, discountCents: cents(1050), totalCents: cents(1850) },
        paymentMethod: 'on_site',
        // Deux cadeaux (lot 28) : la réservation porte la somme des points.
        loyalty: {
          memberId,
          rewards: [
            {
              rewardId: 'rw-pizza',
              name: 'Pizza',
              productId: 'p-margherita',
              costPoints: 900,
              discountCents: 1050,
            },
            {
              rewardId: 'rw-tiramisu',
              name: 'Tiramisu',
              productId: 'p-tiramisu',
              costPoints: 100,
              discountCents: 0,
            },
          ],
        },
      };
    };
    const a = await store.createOrder(withReward('cadeau-a'));
    if (!a.ok) throw new Error('commande refusée');
    expect(await store.rewardHolds(BELLA, memberId, null)).toEqual([
      { status: 'confirmed', points: 1000, createdAt: expect.any(Date) as Date },
    ]);
    const [row] = await sql<{ loyalty_reward_id: string; loyalty_rewards: unknown }[]>`
      select loyalty_reward_id, loyalty_rewards from public.orders where id = ${a.order.id}`;
    expect(row?.loyalty_reward_id).toBe('rw-pizza');
    expect(
      readOrderRewards(row?.loyalty_rewards, {
        rewardId: null,
        productId: null,
        points: null,
        discountCents: 0,
      }).map((r) => [r.rewardId, r.costPoints]),
    ).toEqual([
      ['rw-pizza', 900],
      ['rw-tiramisu', 100],
    ]);
    // La même commande rejouée ne se réserve pas elle-même.
    expect(await store.rewardHolds(BELLA, memberId, `test-${run}-cadeau-a`)).toEqual([]);
    // Réglée chez Splash360 : plus de réservation.
    await sql`update public.orders set loyalty_settled_at = now() where id = ${a.order.id}`;
    expect(await store.rewardHolds(BELLA, memberId, null)).toEqual([]);
    // Une autre enseigne ne voit rien.
    expect(await store.rewardHolds(GREEN, memberId, null)).toEqual([]);
    // « Mes commandes » (lot 11) : la commande du membre, avec ses articles et son restaurant.
    const history = await store.memberOrders(BELLA, memberId, { limit: 10, beforeNumber: null });
    expect(history.map((o) => o.id)).toContain(a.order.id);
    expect(history[0]).toMatchObject({ paymentMethod: 'on_site', status: 'confirmed' });
    expect(history[0]?.items.length).toBeGreaterThan(0);
    expect(
      await store.memberOrders(BELLA, memberId, { limit: 10, beforeNumber: a.order.number }),
    ).toEqual([]);
    expect(await store.memberOrders(GREEN, memberId, { limit: 10, beforeNumber: null })).toEqual(
      [],
    );
  });

  it('code promo : enregistré avec la commande, une fois par client, plafond respecté', async () => {
    const restaurantId = await bellaId();
    const slot = '2030-01-18T11:00:00.000Z';
    const promos = createPostgresPromoStore(sql);
    const created = await promos.createPromo(BELLA, {
      code: `P${run.slice(-8).toUpperCase()}`,
      kind: 'fixed',
      value: 300,
      minSubtotalCents: 0,
      startsAt: null,
      endsAt: null,
      maxUses: 2,
      active: true,
    });
    if (created === 'conflict') throw new Error('code en double');
    const code = `P${run.slice(-8).toUpperCase()}`;
    expect(
      await promos.createPromo(BELLA, {
        code,
        kind: 'percent',
        value: 5,
        minSubtotalCents: 0,
        startsAt: null,
        endsAt: null,
        maxUses: null,
        active: true,
      }),
    ).toBe('conflict');
    const withPromo = (key: string, email: string): NewOrder => {
      const base = newOrder(restaurantId, key, slot, null);
      return {
        ...base,
        maxOrdersPerSlot: null,
        customer: { ...base.customer, email },
        totals: {
          ...base.totals,
          promoDiscountCents: cents(300),
          totalCents: cents(base.totals.totalCents - 300),
        },
        promo: { id: created.id, code: `P${run.slice(-8).toUpperCase()}` },
      };
    };
    const a = await store.createOrder(withPromo('promo-a', `a-${run}@test.fr`));
    expect(a.ok).toBe(true);
    expect(await store.createOrder(withPromo('promo-b', `a-${run}@test.fr`))).toEqual({
      ok: false,
      error: 'promo_already_used',
    });
    expect((await store.createOrder(withPromo('promo-c', `c-${run}@test.fr`))).ok).toBe(true);
    expect(await store.createOrder(withPromo('promo-d', `d-${run}@test.fr`))).toEqual({
      ok: false,
      error: 'promo_exhausted',
    });
    const listed = await promos.listPromos(BELLA);
    expect(listed.find((p) => p.id === created.id)?.uses).toBe(2);
    expect(await promos.setPromoActive(BELLA, created.id, false)).toBe(true);
    expect((await store.findPromo(BELLA, `P${run.slice(-8).toUpperCase()}`))?.active).toBe(false);
  });

  it('fige les promotions de catalogue : remises par ligne, remise et frais de commande', async () => {
    const restaurantId = await bellaId();
    const base = newOrder(restaurantId, 'catalogue', '2030-01-23T11:00:00.000Z', null);
    // 2 × 14,50 = 29,00 ; un article offert (14,50), 10 % de 14,50 (1,45), frais 0,50.
    const created = await store.createOrder({
      ...base,
      totals: {
        ...base.totals,
        catalogDiscountCents: cents(1595),
        catalogFeeCents: cents(50),
        totalCents: cents(2900 - 1595 + 50),
      },
      catalog: {
        items: [
          {
            line: 0,
            ruleId: 'modifier4_emporter',
            name: '1 acheté = 1 offert',
            units: 1,
            unitDiscountCents: cents(1450),
            percentLabel: '100%',
          },
        ],
        itemDiscountCents: cents(1450),
        orderDiscount: {
          ruleId: 'dix_emporter',
          name: '10 %',
          kind: 'discount',
          cents: cents(145),
          valueLabel: '10%',
          vatRate: null,
        },
        fees: [
          {
            ruleId: 'sac_emporter',
            name: 'Sac',
            kind: 'fee',
            cents: cents(50),
            valueLabel: '0.5€',
            vatRate: 0.2,
          },
        ],
        discountCents: cents(1595),
        feeCents: cents(50),
      },
    });
    if (!created.ok) throw new Error('commande refusée');
    const detail = await reader.getOrderDetail(BELLA, created.order.id);
    expect(detail?.totals).toMatchObject({
      catalogDiscountCents: 1595,
      catalogFeeCents: 50,
      totalCents: 1355,
    });
    expect(detail?.lines[0]?.discounts).toEqual([
      {
        ruleId: 'modifier4_emporter',
        name: '1 acheté = 1 offert',
        units: 1,
        unitDiscountCents: 1450,
        percentLabel: '100%',
      },
    ]);
    expect(detail?.catalogAdjustments?.map((a) => [a.kind, a.name, a.cents, a.vatRate])).toEqual([
      ['discount', '10 %', 145, null],
      ['fee', 'Sac', 50, 0.2],
    ]);
    // Total incohérent : refusé par la base.
    await expect(
      store.createOrder({
        ...newOrder(restaurantId, 'catalogue-faux', '2030-01-23T11:00:00.000Z', null),
        totals: { ...base.totals, catalogDiscountCents: cents(100) },
      }),
    ).rejects.toThrow();
  });

  it('client sans e-mail : reconnu par son téléphone, sans doublon', async () => {
    const restaurantId = await bellaId();
    const slot = '2030-01-17T11:00:00.000Z';
    const phone = `06 ${run.slice(-8).replace(/(\d\d)(?=\d)/g, '$1 ')}`;
    const noEmail = (key: string): NewOrder => {
      const base = newOrder(restaurantId, key, slot, null);
      return { ...base, customer: { ...base.customer, email: null, phone } };
    };
    const first = await store.createOrder(noEmail('sans-mail-1'));
    const second = await store.createOrder(noEmail('sans-mail-2'));
    if (!first.ok || !second.ok) throw new Error('commande refusée');
    const rows = await sql<{ customer_id: string; email: string | null; contact_key: string }[]>`
      select o.customer_id, c.email, c.contact_key from public.orders o
      join public.customers c on c.id = o.customer_id
      where o.id in ${sql([first.order.id, second.order.id])}`;
    expect(rows).toHaveLength(2);
    expect(rows[0]?.customer_id).toBe(rows[1]?.customer_id);
    expect(rows[0]?.email).toBeNull();
    expect(rows[0]?.contact_key).toMatch(/^tel:\+336\d{8}$/);
  });
});
