import type { MenuDto, ProductDto } from '@splash360/contracts';
import { describe, expect, it } from 'vitest';
import { categoryTiles, featuredProducts, heroProduct, homeRestaurant } from './featured';

const product = (id: string, featured: boolean, available = true): ProductDto => ({
  id,
  name: id,
  description: null,
  priceCents: 590,
  imageUrl: null,
  available,
  allergens: [],
  optionGroups: [],
  featured,
  promo: null,
});

const menu: MenuDto = {
  restaurantId: '7cb95cb9-a290-46be-95b5-7720ffbf27b2',
  stale: false,
  fetchedAt: '2026-11-25T10:00:00.000Z',
  categories: [
    { id: 'a', name: 'Burgers', products: [product('smash', true), product('classic', false)] },
    { id: 'b', name: 'Sides', products: [product('frites', true, false), product('wings', true)] },
    { id: 'c', name: 'Bon plan', products: [product('smash', true)] },
  ],
};

describe('mise en avant sur l’accueil', () => {
  it('garde les produits mis en avant et disponibles, une seule fois, dans l’ordre de la carte', () => {
    expect(featuredProducts(menu).map((p) => p.id)).toEqual(['smash', 'wings']);
    expect(featuredProducts(menu, 1).map((p) => p.id)).toEqual(['smash']);
    expect(featuredProducts(undefined)).toEqual([]);
  });

  it('prend le premier restaurant ouvert à la commande', () => {
    const r = (id: string, status: 'active' | 'paused') => ({
      id,
      name: id,
      addressLine: '',
      postalCode: '',
      city: '',
      status,
      latitude: null,
      longitude: null,
    });
    expect(homeRestaurant([r('x', 'paused'), r('y', 'active')])).toBe('y');
    expect(homeRestaurant([r('x', 'paused')])).toBe('x');
    expect(homeRestaurant([])).toBeNull();
    expect(homeRestaurant(undefined)).toBeNull();
  });

  it('illustre chaque catégorie non vide par la première photo de ses produits', () => {
    const withPhoto: MenuDto = {
      ...menu,
      categories: [
        ...menu.categories,
        { id: 'd', name: 'Vide', products: [] },
        {
          id: 'e',
          name: 'Desserts',
          products: [product('cookie', false), { ...product('brownie', false), imageUrl: 'b.png' }],
        },
      ],
    };
    expect(categoryTiles(withPhoto)).toEqual([
      { id: 'a', name: 'Burgers', imageUrl: null },
      { id: 'b', name: 'Sides', imageUrl: null },
      { id: 'c', name: 'Bon plan', imageUrl: null },
      { id: 'e', name: 'Desserts', imageUrl: 'b.png' },
    ]);
    expect(categoryTiles(undefined)).toEqual([]);
  });

  it('choisit le produit à la une : mis en avant avec photo, sinon le premier disponible avec photo', () => {
    const photo = (p: ProductDto): ProductDto => ({ ...p, imageUrl: `https://img/${p.id}.png` });
    const withPhotos: MenuDto = {
      ...menu,
      categories: [
        {
          id: 'a',
          name: 'Burgers',
          products: [product('smash', true), photo(product('classic', false))],
        },
        { id: 'b', name: 'Sides', products: [photo(product('wings', true))] },
      ],
    };
    expect(heroProduct(withPhotos)?.id).toBe('wings');
    const noFeatured: MenuDto = {
      ...menu,
      categories: [
        {
          id: 'a',
          name: 'Burgers',
          products: [photo(product('off', false, false)), photo(product('classic', false))],
        },
      ],
    };
    expect(heroProduct(noFeatured)?.id).toBe('classic');
    expect(heroProduct(menu)).toBeNull();
    expect(heroProduct(undefined)).toBeNull();
  });
});
