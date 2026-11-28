import type { MenuDto, ProductDto, RestaurantDto } from '@splash360/contracts';

/** Restaurant dont l'accueil montre la carte : le premier ouvert à la commande, sinon le premier. */
export function homeRestaurant(restaurants: readonly RestaurantDto[] | undefined): string | null {
  if (!restaurants || restaurants.length === 0) return null;
  return (restaurants.find((r) => r.status === 'active') ?? restaurants[0])?.id ?? null;
}

/** Produits mis en avant par la marque (« En ce moment »), disponibles, sans doublon. */
export function featuredProducts(menu: MenuDto | undefined, max = 10): ProductDto[] {
  if (!menu) return [];
  const seen = new Set<string>();
  const out: ProductDto[] = [];
  for (const cat of menu.categories)
    for (const p of cat.products)
      if (p.featured && p.available && !seen.has(p.id) && out.length < max) {
        seen.add(p.id);
        out.push(p);
      }
  return out;
}

/** Catégorie du carrousel « La carte » de l'accueil, illustrée par la photo de son premier produit. */
export interface CategoryTile {
  readonly id: string;
  readonly name: string;
  readonly imageUrl: string | null;
}

/** Catégories non vides de la carte, dans l'ordre, avec la première photo de produit trouvée. */
export function categoryTiles(menu: MenuDto | undefined): CategoryTile[] {
  return (menu?.categories ?? [])
    .filter((c) => c.products.length > 0)
    .map((c) => ({
      id: c.id,
      name: c.name,
      imageUrl: c.products.find((p) => p.imageUrl)?.imageUrl ?? null,
    }));
}

/**
 * Produit à la une de l'accueil : le premier mis en avant qui a une photo, sinon le premier
 * produit disponible avec photo. null sans photo sur la carte.
 */
export function heroProduct(menu: MenuDto | undefined): ProductDto | null {
  const withPhoto = featuredProducts(menu).find((p) => p.imageUrl);
  if (withPhoto) return withPhoto;
  for (const cat of menu?.categories ?? [])
    for (const p of cat.products) if (p.available && p.imageUrl) return p;
  return null;
}
