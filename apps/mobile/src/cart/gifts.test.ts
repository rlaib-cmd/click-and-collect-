import { describe, expect, it } from 'vitest';
import { formatPrice } from '../lib/format';
import { giftUnitsByLine, linePriceLabel, orderLineGiftUnits } from './gifts';

const line = (productId: string, quantity: number) => ({ productId, quantity });

describe('giftUnitsByLine', () => {
  it('ne marque rien sans cadeau', () => {
    expect(giftUnitsByLine([], [line('a', 2), line('b', 1)])).toEqual([0, 0]);
  });

  it('offre une unité du produit par cadeau, sur sa ligne', () => {
    expect(giftUnitsByLine([{ productId: 'b' }], [line('a', 2), line('b', 3)])).toEqual([0, 1]);
  });

  it('additionne les cadeaux du même produit sur la même ligne', () => {
    expect(
      giftUnitsByLine([{ productId: 'a' }, { productId: 'a' }], [line('a', 3), line('b', 1)]),
    ).toEqual([2, 0]);
  });

  it('passe à la ligne suivante du produit quand la première est entièrement offerte', () => {
    expect(
      giftUnitsByLine(
        [{ productId: 'a' }, { productId: 'a' }, { productId: 'a' }],
        [line('a', 1), line('b', 1), line('a', 2)],
      ),
    ).toEqual([1, 0, 2]);
  });

  it('ignore un cadeau sans ligne libre de son produit (le serveur le refusera)', () => {
    expect(
      giftUnitsByLine([{ productId: 'a' }, { productId: 'a' }, { productId: 'c' }], [line('a', 1)]),
    ).toEqual([1]);
  });
});

describe('orderLineGiftUnits', () => {
  it('reprend le nombre d’articles offerts enregistré', () => {
    expect(orderLineGiftUnits({ gift: true, giftUnits: 2 })).toBe(2);
  });

  it('compte un article pour une ligne cadeau d’un ancien serveur', () => {
    expect(orderLineGiftUnits({ gift: true, giftUnits: 0 })).toBe(1);
    expect(orderLineGiftUnits({ gift: true })).toBe(1);
  });

  it('ne compte rien pour une ligne payée', () => {
    expect(orderLineGiftUnits({ gift: false, giftUnits: 0 })).toBe(0);
  });
});

describe('linePriceLabel', () => {
  it('affiche « Offert » quand tous les articles sont offerts', () => {
    expect(linePriceLabel(2, 2, 0)).toBe('Offert');
  });

  it('affiche le prix quand une partie seulement est offerte', () => {
    expect(linePriceLabel(1, 2, 650)).toBe(formatPrice(650));
    expect(linePriceLabel(0, 1, 250)).toBe(formatPrice(250));
  });
});
