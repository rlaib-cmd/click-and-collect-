import type { Splash360Client, Splash360Commande, Splash360Reglement } from '@splash360/api-menu';
import { Splash360Error } from '@splash360/api-menu';
import { cents } from '@splash360/core';
import type { OrderDetail, Restaurant } from '@splash360/db';
import { describe, expect, it } from 'vitest';
import { PosRejectedError } from './gateway';
import {
  createSplash360PosGateway,
  euros,
  isoWithOffset,
  splash360SalesSource,
  splitName,
  toIngredients,
  toSplash360Commande,
} from './splash360';

const restaurant = { id: 'r1', splash360Live: true } as Restaurant;

function order(overrides: Partial<OrderDetail> = {}): OrderDetail {
  return {
    id: '11111111-2222-4333-8444-555555555555',
    tenantId: 't1',
    restaurantId: 'r1',
    number: 1042,
    status: 'pending_payment',
    mode: 'pickup',
    requestedSlot: '2026-11-24T11:30:00.000Z',
    estimatedAt: '2026-11-24T11:30:00.000Z',
    createdAt: '2026-11-24T10:00:00.000Z',
    totals: {
      subtotalCents: cents(1890),
      deliveryFeeCents: cents(0),
      serviceFeeCents: cents(50),
      discountCents: cents(350),
      promoDiscountCents: cents(100),
      catalogDiscountCents: cents(0),
      catalogFeeCents: cents(0),
      totalCents: cents(1490),
    },
    refundedCents: 0,
    customer: { name: 'Camille Martin', email: 'camille@example.test', phone: '+33600000000' },
    deliveryAddress: null,
    lines: [
      {
        productId: 'prd87',
        name: 'Bills Smoke',
        quantity: 1,
        unitPriceCents: 1290,
        totalCents: 1290,
        note: 'Sans oignon',
        options: [{ groupId: 'g1', optionId: 'ing118', name: 'Cheddar', priceCents: 100 }],
      },
      {
        productId: 'prd1826',
        name: 'Frites',
        quantity: 2,
        unitPriceCents: 300,
        totalCents: 600,
        note: null,
        options: [],
      },
    ],
    events: [],
    accessTokenHash: null,
    paymentMethod: 'online',
    loyalty: null,
    ...overrides,
  };
}

describe('toSplash360Commande', () => {
  const commande = toSplash360Commande(order(), { feeVatRate: 0.2 });

  it('dépose la commande en attente, avec le total calculé par le serveur', () => {
    expect(commande).toMatchObject({
      status: 'standby',
      mode: 'emporter',
      total: 14.9,
      orderNumber: '1042',
    });
  });

  it('traduit les lignes : produit Splash360, prix hors options, options en ingrédients', () => {
    expect(commande.items).toEqual([
      {
        itemid: 1,
        produitid: 'prd87',
        quantite: 1,
        price: 11.9,
        ingredients: [{ ingredient: 'ing118', qte: 1, price: 1 }],
      },
      { itemid: 2, produitid: 'prd1826', quantite: 2, price: 3, ingredients: [] },
    ]);
  });

  it('met l’heure de retrait et les notes de ligne en commentaires', () => {
    expect(commande.comments).toEqual([
      [
        { id: 1, text: 'Commande en ligne n° 1042 · Retrait prévu à 12h30' },
        { id: 2, itemid: 1, text: 'Sans oignon' },
      ],
    ]);
  });

  it('transmet remises et frais en modificateurs, frais au format exact de Splash360', () => {
    expect(commande.modificateurs).toEqual([
      { type: 'discount', valeur: '3.50€', nom: 'Cadeau fidélité' },
      { type: 'discount', valeur: '1.00€', nom: 'Code promo' },
      {
        modificateur_id: 'frais_service',
        type: 'frais',
        valeur: '0.50€',
        taux: 0.2,
        item: null,
        ingredient: null,
        nom: 'Frais',
        operation: 1,
      },
    ]);
    const delivery = toSplash360Commande(
      order({
        totals: { ...order().totals, deliveryFeeCents: cents(100), serviceFeeCents: cents(0) },
      }),
      { feeVatRate: 0.2 },
    );
    expect(delivery.modificateurs.at(-1)).toEqual({
      modificateur_id: 'frais_livraison',
      type: 'frais',
      valeur: '1.00€',
      taux: 0.2,
      item: null,
      ingredient: null,
      nom: 'Frais',
      operation: 1,
    });
  });

  it('promotions de catalogue : une remise par article remisé (pourcentage, nom exact), remise et frais de commande', () => {
    const base = order();
    const c = toSplash360Commande(
      order({
        totals: {
          ...base.totals,
          discountCents: cents(0),
          promoDiscountCents: cents(0),
          catalogDiscountCents: cents(300 + 390 + 100),
          catalogFeeCents: cents(20),
          totalCents: cents(1890 + 50 - 790 + 20),
        },
        lines: [
          {
            ...base.lines[0]!,
            discounts: [
              {
                ruleId: 'r2_emporter',
                name: 'Burger à 3,90 € de moins',
                units: 1,
                unitDiscountCents: cents(390),
                percentLabel: '30.23%',
              },
            ],
          },
          {
            ...base.lines[1]!,
            quantity: 4,
            totalCents: 1200,
            discounts: [
              {
                ruleId: 'modifier4_emporter',
                name: '3 acheter = 1',
                units: 1,
                unitDiscountCents: cents(300),
                percentLabel: '100%',
              },
            ],
          },
        ],
        catalogAdjustments: [
          {
            ruleId: 'dix_emporter',
            name: '10% commande',
            kind: 'discount',
            cents: cents(100),
            valueLabel: '10%',
            vatRate: 0,
          },
          {
            ruleId: 'sac_emporter',
            name: 'Sac',
            kind: 'fee',
            cents: cents(20),
            valueLabel: '0.2€',
            vatRate: null,
          },
        ],
      }),
      { feeVatRate: 0.2 },
    );
    expect(c.items[0]?.modificateurs).toEqual([
      {
        type: 'discount',
        origin: 'bogo',
        nom: 'Burger à 3,90 € de moins',
        operation: -1,
        valeur: '30.23%',
        itemOnly: true,
      },
    ]);
    expect(c.items[1]?.modificateurs).toHaveLength(1);
    expect(c.modificateurs).toEqual([
      { type: 'discount', valeur: '10%', nom: '10% commande', operation: -1 },
      expect.objectContaining({ modificateur_id: 'frais_service' }),
      {
        modificateur_id: 'sac_emporter',
        type: 'frais',
        valeur: '0.2€',
        taux: 0.2,
        item: null,
        ingredient: null,
        nom: 'Sac',
        operation: 1,
      },
    ]);
    // Deux articles remisés sur la même ligne : deux entrées.
    const two = toSplash360Commande(
      order({
        lines: [
          {
            ...base.lines[1]!,
            quantity: 8,
            discounts: [
              {
                ruleId: 'modifier4_emporter',
                name: '3 acheter = 1',
                units: 2,
                unitDiscountCents: cents(300),
                percentLabel: '100%',
              },
            ],
          },
        ],
      }),
      { feeVatRate: 0.2 },
    );
    expect(two.items[0]?.modificateurs?.map((m) => [m.nom, m.valeur])).toEqual([
      ['3 acheter = 1', '100%'],
      ['3 acheter = 1', '100%'],
    ]);
  });

  it('cadeau fidélité : remise d’article sur le produit offert (prix de base en pourcentage)', () => {
    const c = toSplash360Commande(
      order({
        loyalty: {
          memberId: 'm1',
          rewardId: 'rw',
          rewardPoints: 100,
          rewardProductId: 'prd1826',
          rewards: [
            { rewardId: 'rw', name: '', productId: 'prd1826', costPoints: 100, discountCents: 350 },
          ],
          settled: false,
        },
      }),
      { feeVatRate: 0.2 },
    );
    // Remise de 3,50 € sur des frites à 3,00 € : plafonnée à 100 %.
    expect(c.items[1]?.modificateurs).toEqual([
      {
        type: 'discount',
        origin: 'loyalty',
        nom: 'Cadeau fidélité',
        operation: -1,
        valeur: '100%',
        itemOnly: true,
      },
    ]);
    expect(c.modificateurs.map((m) => m.nom)).toEqual(['Code promo', 'Frais']);
    const burger = toSplash360Commande(
      order({
        totals: { ...order().totals, discountCents: cents(1190) },
        loyalty: {
          memberId: 'm1',
          rewardId: 'rw',
          rewardPoints: 100,
          rewardProductId: 'prd87',
          rewards: [
            { rewardId: 'rw', name: '', productId: 'prd87', costPoints: 100, discountCents: 1190 },
          ],
          settled: false,
        },
      }),
      { feeVatRate: 0.2 },
    );
    // Prix de base 11,90 € offert sur un article à 12,90 € (option comprise).
    expect(burger.items[0]?.modificateurs?.[0]?.valeur).toBe('92.25%');
  });

  it('plusieurs cadeaux : une remise d’article par cadeau, sur leurs lignes (lot 28)', () => {
    const c = toSplash360Commande(
      order({
        totals: { ...order().totals, discountCents: cents(1490) },
        loyalty: {
          memberId: 'm1',
          rewardId: 'rw-menu',
          rewardPoints: 450,
          rewardProductId: 'prd87',
          rewards: [
            {
              rewardId: 'rw-menu',
              name: 'Menu',
              productId: 'prd87',
              costPoints: 300,
              discountCents: 1190,
            },
            {
              rewardId: 'rw-side',
              name: 'Side',
              productId: 'prd1826',
              costPoints: 150,
              discountCents: 300,
            },
          ],
          settled: false,
        },
      }),
      { feeVatRate: 0.2 },
    );
    expect(c.items.map((i) => i.modificateurs?.map((m) => [m.origin, m.valeur]))).toEqual([
      [['loyalty', '92.25%']],
      [['loyalty', '100%']],
    ]);
    expect(c.modificateurs.map((m) => m.nom)).not.toContain('Cadeau fidélité');
  });

  it('heure choisie dans `scheduledAt` (heure de Paris, décalage compris) ; rien pour « dès que possible »', () => {
    expect(commande.scheduledAt).toBe('2026-11-24T12:30:00.000+01:00');
    const summer = toSplash360Commande(order({ requestedSlot: '2026-07-01T10:15:30.177Z' }), {
      feeVatRate: 0.2,
    });
    expect(summer.scheduledAt).toBe('2026-07-01T12:15:30.177+02:00');
    const asap = toSplash360Commande(order({ requestedSlot: null }), { feeVatRate: 0.2 });
    expect(asap).not.toHaveProperty('scheduledAt');
    expect(isoWithOffset('2026-11-26T13:22:22.177Z', 'Europe/Paris')).toBe(
      '2026-11-26T14:22:22.177+01:00',
    );
    expect(isoWithOffset('2026-11-26T13:22:22.177Z', 'UTC')).toBe('2026-11-26T13:22:22.177+00:00');
  });

  it('étapes imbriquées sur trois niveaux : à plat, `parentid` = ingrédient parent direct', () => {
    expect(
      toIngredients([
        { optionId: 'ing1-typA', priceCents: 100 },
        { optionId: 'ing1-typA>ing2-typB', priceCents: 0 },
        { optionId: 'ing1-typA>ing2-typB>ing3-typC', priceCents: 50 },
        { optionId: 'ing1-typA>ing2-typB>ing3-typC', priceCents: 50 },
        { optionId: 'ing1-typA>ing2-typB>ing3-typC>ing4-typD', priceCents: 0 },
      ]),
    ).toEqual([
      { ingredient: 'ing1-typA', qte: 1, price: 1 },
      { ingredient: 'ing2-typB', qte: 1, price: 0, ingid: 'ing2-typB', parentid: 'ing1-typA' },
      // Prix unitaire avec `qte` > 1 (confirmé le 26/11).
      { ingredient: 'ing3-typC', qte: 2, price: 0.5, ingid: 'ing3-typC', parentid: 'ing2-typB' },
      { ingredient: 'ing4-typD', qte: 1, price: 0, ingid: 'ing4-typD', parentid: 'ing3-typC' },
    ]);
  });

  it('ingrédients : identifiant complet, même option deux fois en `qte: 2`, étape imbriquée à plat', () => {
    const formule = toSplash360Commande(
      order({
        lines: [
          {
            productId: 'prd15156',
            name: 'Menu',
            quantity: 1,
            unitPriceCents: 600 + 50 + 50 + 150,
            totalCents: 850,
            note: null,
            options: [
              {
                groupId: 'typ2076',
                optionId: 'ing15412-typ2076',
                name: 'Algérienne',
                priceCents: 50,
              },
              {
                groupId: 'typ2076',
                optionId: 'ing15412-typ2076',
                name: 'Algérienne',
                priceCents: 50,
              },
              { groupId: 'typ2079', optionId: 'ing15278-typ2079', name: 'Frites', priceCents: 150 },
              {
                groupId: 'ing15278-typ2079>typ2081',
                optionId: 'ing15278-typ2079>ing15300-typ2081',
                name: 'Salées',
                priceCents: 0,
              },
            ],
          },
        ],
      }),
      { feeVatRate: 0.2 },
    );
    expect(formule.items).toEqual([
      {
        itemid: 1,
        produitid: 'prd15156',
        quantite: 1,
        price: 6,
        ingredients: [
          { ingredient: 'ing15412-typ2076', qte: 2, price: 0.5 },
          { ingredient: 'ing15278-typ2079', qte: 1, price: 1.5 },
          {
            ingredient: 'ing15300-typ2081',
            qte: 1,
            price: 0,
            ingid: 'ing15300-typ2081',
            parentid: 'ing15278-typ2079',
          },
        ],
      },
    ]);
  });

  it('renseigne le client et, en livraison, son adresse', () => {
    expect(commande.client).toEqual({
      prenom: 'Camille',
      nom: 'Martin',
      telephone: '+33600000000',
      email: 'camille@example.test',
      mode: 'emporter',
    });
    const delivery = toSplash360Commande(
      order({
        mode: 'delivery',
        requestedSlot: null,
        deliveryAddress: {
          label: '1 rue Exemple',
          postalCode: '75001',
          city: 'Paris',
          latitude: null,
          longitude: null,
          instructions: 'Code 1234',
        },
      }),
      { feeVatRate: 0.1 },
    );
    expect(delivery.mode).toBe('livraison');
    expect(delivery.client).toMatchObject({
      adresse: '1 rue Exemple',
      codepostal: '75001',
      ville: 'Paris',
      commentaire: 'Code 1234',
      mode: 'livraison',
    });
    expect(delivery.comments[0]?.[0]?.text).toBe(
      'Commande en ligne n° 1042 · Dès que possible (estimé 12h30)',
    );
  });
});

describe('montants et noms', () => {
  it('convertit les centimes en euros sans erreur d’arrondi', () => {
    expect(euros(1490)).toBe(14.9);
    expect(euros(10)).toBe(0.1);
    expect(euros(0)).toBe(0);
    expect(euros(123456)).toBe(1234.56);
  });

  it('sépare prénom et nom', () => {
    expect(splitName('Camille Martin')).toEqual({ prenom: 'Camille', nom: 'Martin' });
    expect(splitName('Jean Pierre  Dupont')).toEqual({ prenom: 'Jean Pierre', nom: 'Dupont' });
    expect(splitName('Prince')).toEqual({ prenom: 'Prince', nom: 'Prince' });
  });
});

describe('caisse Splash360', () => {
  function fakeClient(status: unknown = { status: 'ready' }) {
    const sent: { commandes: Splash360Commande[]; reglements: Splash360Reglement[][] } = {
      commandes: [],
      reglements: [],
    };
    const client: Splash360Client = {
      getMenus: () => Promise.resolve({}),
      getMenusAt: () => Promise.resolve({}),
      listSales: () => Promise.resolve({}),
      submitCommande(c) {
        sent.commandes.push(c);
        return Promise.resolve({ ticketId: 'ticket-1' });
      },
      getCommandeStatus: () => Promise.resolve(status),
      submitPaiement(_t, r) {
        sent.reglements.push([...r]);
        return Promise.resolve();
      },
    };
    return { client, sent };
  }

  it('dépose, lit le statut et notifie un paiement par carte ou sur place', async () => {
    const { client, sent } = fakeClient();
    const pos = createSplash360PosGateway(client, { feeVatRate: 0.2 });
    expect(await pos.openTicket(order(), restaurant)).toEqual({ ticketId: 'ticket-1' });
    expect(
      await pos.ticketStatus({
        ticketId: 'ticket-1',
        restaurant,
        openedAt: new Date(),
        paymentSentAt: null,
      }),
    ).toEqual({ state: 'ready', raw: 'ready' });
    await pos.submitPayment(
      { ticketId: 'ticket-1', restaurant },
      { method: 'card', amountCents: 1490, reference: 'pi_123' },
    );
    await pos.submitPayment({ ticketId: 'ticket-1', restaurant }, { method: 'on_site' });
    expect(sent.reglements).toEqual([[{ type: 'carte', valeur: 14.9, detail: 'pi_123' }], []]);
  });

  it('transforme les erreurs Splash360 en refus de caisse, réessayables ou non', async () => {
    const client: Splash360Client = {
      ...fakeClient().client,
      submitCommande: () => Promise.reject(new Splash360Error('HTTP 503', 503, true)),
      submitPaiement: () => Promise.reject(new Splash360Error('Ticket inconnu', 200, false)),
    };
    const pos = createSplash360PosGateway(client, { feeVatRate: 0.2 });
    await expect(pos.openTicket(order(), restaurant)).rejects.toMatchObject({
      name: 'PosRejectedError',
      retryable: true,
    });
    const error = await pos
      .submitPayment({ ticketId: 't', restaurant }, { method: 'on_site' })
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(PosRejectedError);
    expect(error).toMatchObject({ retryable: false });
  });
});

describe('export des ventes pour l’achat vérifié (lot 20)', () => {
  const base: Splash360Client = {
    getMenus: () => Promise.resolve({}),
    getMenusAt: () => Promise.resolve({}),
    listSales: () => Promise.resolve({}),
    submitCommande: () => Promise.resolve({ ticketId: 't' }),
    getCommandeStatus: () => Promise.resolve({}),
    submitPaiement: () => Promise.resolve(),
  };

  it('demande une journée entière, ventes encaissées et annulées, 100 par page', async () => {
    const queries: unknown[] = [];
    const source = splash360SalesSource({
      ...base,
      listSales(q) {
        queries.push(q);
        return Promise.resolve({ data: [], pagination: { hasNextPage: false } });
      },
    });
    expect(await source.fetchPage('2026-11-24', 2)).toEqual({
      ok: true,
      page: { sales: [], hasNextPage: false, skipped: 0 },
    });
    expect(queries).toEqual([
      {
        fromDate: '2026-11-24',
        toDate: '2026-11-24',
        status: 'confirmed,deleted',
        page: 2,
        pageSize: 100,
      },
    ]);
  });

  it('pause d’une minute (429) distinguée d’une panne ou d’un format inconnu', async () => {
    const failing = (error: Error) =>
      splash360SalesSource({ ...base, listSales: () => Promise.reject(error) });
    const wait = new Splash360Error('un export par minute', 429, true, 30_000);
    expect(await failing(wait).fetchPage('2026-11-24', 0)).toMatchObject({
      ok: false,
      reason: 'rate_limited',
    });
    const down = new Splash360Error('HTTP 500', 500, true);
    expect(await failing(down).fetchPage('2026-11-24', 0)).toMatchObject({
      ok: false,
      reason: 'error',
    });
    const odd = splash360SalesSource({ ...base, listSales: () => Promise.resolve({ x: 1 }) });
    expect(await odd.fetchPage('2026-11-24', 0)).toMatchObject({ ok: false, reason: 'error' });
  });
});
