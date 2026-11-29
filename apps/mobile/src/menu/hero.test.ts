import type { MenuDto } from '@splash360/contracts';
import { describe, expect, it } from 'vitest';
import { DEFAULT_HERO_RATIO, heroVisualSize, homeHero } from './hero';

const menu: MenuDto = {
  restaurantId: '7cb95cb9-a290-46be-95b5-7720ffbf27b2',
  stale: false,
  fetchedAt: '2026-11-25T10:00:00.000Z',
  categories: [
    {
      id: 'pizzas',
      name: 'Pizzas',
      products: [
        {
          id: 'reine',
          name: 'Reine',
          description: null,
          priceCents: 1190,
          imageUrl: 'https://cdn.test/reine.png',
          available: true,
          allergens: [],
          optionGroups: [],
          featured: true,
          promo: null,
        },
      ],
    },
  ],
};

describe('haut de l’accueil (ADR 0035)', () => {
  it('montre le visuel publié, sinon le produit à la une', () => {
    expect(homeHero('https://cdn.test/affiche.jpg', menu)).toEqual({
      kind: 'visual',
      url: 'https://cdn.test/affiche.jpg',
    });
    expect(homeHero(null, menu)).toMatchObject({ kind: 'product', product: { id: 'reine' } });
    expect(homeHero(undefined, undefined)).toEqual({ kind: 'product', product: null });
    expect(homeHero('  ', menu).kind).toBe('product');
  });

  it('cadre à la proportion de l’image, plafonné à 55 % de l’écran', () => {
    // iPhone 390 × 844 : 390 / (1320/1718) ≈ 508 > 464 (55 %) → plafonné, rogné en cover.
    expect(heroVisualSize({ screenWidth: 390, screenHeight: 844 })).toEqual({
      width: 390,
      height: 464,
    });
    // Image paysage chargée : sa propre proportion, sous le plafond.
    expect(
      heroVisualSize({ screenWidth: 390, screenHeight: 844, image: { width: 1600, height: 900 } }),
    ).toEqual({ width: 390, height: 219 });
    // Grand écran : largeur bornée, centrée.
    expect(heroVisualSize({ screenWidth: 1440, screenHeight: 2000 })).toEqual({
      width: 560,
      height: Math.round(560 / DEFAULT_HERO_RATIO),
    });
    // Dimensions invalides : proportion par défaut.
    expect(
      heroVisualSize({ screenWidth: 390, screenHeight: 2000, image: { width: 0, height: 0 } }),
    ).toEqual({ width: 390, height: Math.round(390 / DEFAULT_HERO_RATIO) });
  });
});
