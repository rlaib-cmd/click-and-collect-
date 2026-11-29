import { describe, expect, it } from 'vitest';
import {
  cartReducer,
  EMPTY_CART,
  giftsOn,
  unitsOf,
  itemCount,
  parseStoredCart,
  reorderCart,
  type CartState,
} from './cart';

const add = (
  state: CartState,
  productId: string,
  optionIds: string[] = [],
  quantity = 1,
  note: string | null = null,
  restaurantId = 'r1',
) => cartReducer(state, { type: 'add', restaurantId, productId, optionIds, quantity, note });

describe('panier', () => {
  it('fusionne un même produit avec les mêmes options, quel que soit leur ordre', () => {
    let s = add(EMPTY_CART, 'p', ['a', 'b']);
    s = add(s, 'p', ['b', 'a'], 2);
    expect(s.lines).toHaveLength(1);
    expect(itemCount(s)).toBe(3);
  });

  it('sépare des options ou des notes différentes', () => {
    let s = add(EMPTY_CART, 'p', ['a']);
    s = add(s, 'p', ['b']);
    s = add(s, 'p', ['a'], 1, 'sans oignon');
    expect(s.lines).toHaveLength(3);
  });

  it('vide le panier si on change de restaurant', () => {
    let s = add(EMPTY_CART, 'p');
    s = add(s, 'q', [], 1, null, 'r2');
    expect(s).toMatchObject({ restaurantId: 'r2', lines: [{ productId: 'q' }] });
  });

  it('borne les quantités et retire une ligne à 0', () => {
    let s = add(EMPTY_CART, 'p', [], 150);
    expect(s.lines[0]?.quantity).toBe(99);
    const key = s.lines[0]?.key ?? '';
    s = cartReducer(s, { type: 'setQuantity', key, quantity: 0 });
    expect(s.lines).toEqual([]);
  });

  it("garde les choix de l'accueil quand on vide le panier, et retombe sur « dès que possible » si le créneau est passé", () => {
    let s = cartReducer(EMPTY_CART, {
      type: 'setup',
      restaurantId: 'r1',
      setup: { mode: 'delivery' },
    });
    s = add(s, 'p');
    s = cartReducer(s, { type: 'clear' });
    expect(s.setup.mode).toBe('delivery');
    const stored = JSON.stringify({
      ...s,
      setup: { ...s.setup, time: { kind: 'scheduled', at: '2020-01-01T10:00:00.000Z' } },
    });
    expect(parseStoredCart(stored).setup.time).toEqual({ kind: 'asap' });
  });

  it('relit un panier sauvegardé et ignore les données corrompues', () => {
    const s = add(EMPTY_CART, 'p', ['a'], 2);
    expect(parseStoredCart(JSON.stringify(s))).toEqual(s);
    expect(parseStoredCart('{pas du json')).toEqual(EMPTY_CART);
    expect(parseStoredCart(null)).toEqual(EMPTY_CART);
    const tampered = JSON.stringify({
      restaurantId: 'r1',
      lines: [{ key: 'k', productId: 'p', quantity: -3, optionIds: [], note: null }],
    });
    expect(parseStoredCart(tampered).lines).toEqual([]);
  });
});

describe('cadeaux choisis (lots 11 et 28)', () => {
  const gift = (rewardId: string, productId: string) =>
    ({ type: 'addReward', reward: { rewardId, productId } }) as const;

  it('garde un cadeau tant que son produit est au panier', () => {
    let s = add(EMPTY_CART, 'frites');
    s = cartReducer(s, gift('rw-1', 'frites'));
    s = add(s, 'burger');
    expect(s.rewards).toEqual([{ rewardId: 'rw-1', productId: 'frites' }]);
    const key = s.lines.find((l) => l.productId === 'frites')?.key ?? '';
    s = cartReducer(s, { type: 'remove', key });
    expect(s.rewards).toEqual([]);
  });

  it('additionne des cadeaux de paliers différents, un article chacun', () => {
    let s = add(add(EMPTY_CART, 'frites'), 'menu');
    s = cartReducer(s, gift('rw-side', 'frites'));
    s = cartReducer(s, gift('rw-menu', 'menu'));
    expect(s.rewards.map((r) => r.rewardId)).toEqual(['rw-side', 'rw-menu']);
    // Un second cadeau sur les frites sans 2e article : refusé.
    s = cartReducer(s, gift('rw-side', 'frites'));
    expect(s.rewards).toHaveLength(2);
    s = cartReducer(s, { type: 'removeReward', index: 0 });
    expect(s.rewards).toEqual([{ rewardId: 'rw-menu', productId: 'menu' }]);
    s = cartReducer(s, { type: 'clearRewards' });
    expect(s.rewards).toEqual([]);
  });

  it('le même cadeau deux fois avec deux articles ; une quantité réduite retire le plus récent', () => {
    let s = add(EMPTY_CART, 'menu');
    const key = s.lines[0]?.key ?? '';
    s = cartReducer(s, { type: 'setQuantity', key, quantity: 2 });
    s = cartReducer(s, gift('rw-menu', 'menu'));
    s = cartReducer(s, gift('rw-menu', 'menu'));
    expect(s.rewards).toHaveLength(2);
    expect(giftsOn(s.rewards, 'menu')).toBe(2);
    expect(unitsOf(s.lines, 'menu')).toBe(2);
    s = cartReducer(s, { type: 'setQuantity', key, quantity: 1 });
    expect(s.rewards).toEqual([{ rewardId: 'rw-menu', productId: 'menu' }]);
  });

  it('relit les cadeaux sauvegardés, l’ancien cadeau unique, et ignore une valeur corrompue', () => {
    let s = add(EMPTY_CART, 'frites');
    s = cartReducer(s, gift('rw-1', 'frites'));
    expect(parseStoredCart(JSON.stringify(s)).rewards).toEqual([
      { rewardId: 'rw-1', productId: 'frites' },
    ]);
    const { rewards: _r, ...old } = s;
    expect(
      parseStoredCart(JSON.stringify({ ...old, reward: { rewardId: 'rw-1', productId: 'frites' } }))
        .rewards,
    ).toEqual([{ rewardId: 'rw-1', productId: 'frites' }]);
    expect(parseStoredCart(JSON.stringify({ ...s, rewards: [{ rewardId: 3 }] })).rewards).toEqual(
      [],
    );
  });

  it('ne reconduit pas les cadeaux en recommandant', () => {
    let s = add(EMPTY_CART, 'frites');
    s = cartReducer(s, gift('rw-1', 'frites'));
    expect(reorderCart(s)?.rewards).toEqual([]);
  });
});

describe('commander comme la dernière fois', () => {
  it('reprend les articles et repasse en « dès que possible »', () => {
    const snapshot = parseStoredCart(
      JSON.stringify({
        restaurantId: 'r1',
        lines: [{ key: 'k', productId: 'bb-original', quantity: 2, optionIds: ['o1'], note: null }],
        setup: {
          mode: 'pickup',
          address: null,
          time: { kind: 'scheduled', at: '2099-01-01T12:00:00.000Z' },
        },
      }),
    );
    expect(reorderCart(snapshot)).toEqual({
      restaurantId: 'r1',
      lines: [{ key: 'k', productId: 'bb-original', quantity: 2, optionIds: ['o1'], note: null }],
      setup: { mode: 'pickup', address: null, time: { kind: 'asap' } },
      rewards: [],
    });
  });

  it('ignore un panier vide ou sans restaurant', () => {
    expect(reorderCart(EMPTY_CART)).toBeNull();
  });
});
