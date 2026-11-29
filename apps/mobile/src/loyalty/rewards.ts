import type { LoyaltyRewardDto, ProductDto } from '@splash360/contracts';
import { router } from 'expo-router';
import { useMemo } from 'react';
import { useMenu, useRestaurants } from '@/api/hooks';
import { giftsOn, unitsOf, type CartAction, type CartState } from '@/cart/cart';
import { rewardProducts } from './points';

/**
 * Carte servant à illustrer les cadeaux : celle du restaurant du panier, sinon du premier
 * restaurant de l'enseigne. Les cadeaux sont des produits de la carte Splash360.
 */
export function useRewardCatalog(cart: Pick<CartState, 'restaurantId'>) {
  const restaurants = useRestaurants();
  const restaurantId = cart.restaurantId ?? restaurants.data?.[0]?.id ?? '';
  const menu = useMenu(restaurantId);
  const categories = useMemo(() => menu.data?.categories ?? [], [menu.data]);
  const products = useMemo(
    () => new Map(categories.flatMap((c) => c.products.map((p) => [p.id, p] as const))),
    [categories],
  );
  return { restaurantId, products, categories };
}

/**
 * Produits d'un palier présents sur la carte : ceux du palier puis toutes ses catégories
 * (lot 16 : « toutes les boissons »), disponibles et sans doublon.
 */
export function tierProducts(
  reward: Pick<LoyaltyRewardDto, 'productIds' | 'categoryIds'>,
  catalog: { readonly categories: readonly { id: string; products: ProductDto[] }[] },
): ProductDto[] {
  return rewardProducts(reward, catalog.categories);
}

/** Un produit sans choix obligatoire s'ajoute directement ; sinon on ouvre sa fiche. */
export function needsChoice(product: ProductDto): boolean {
  return product.optionGroups.some((g) => g.required || g.min > 0);
}

/**
 * Pont « cadeau → carte » (lot 11) : ajoute le produit offert au panier et retient le cadeau,
 * ou ouvre la fiche produit en mode cadeau s'il faut choisir des options. Plusieurs cadeaux
 * s'additionnent (lot 28) : un article par cadeau, ajouté s'il n'y en a pas assez.
 */
export function takeReward(input: {
  readonly rewardId: string;
  readonly product: ProductDto;
  readonly restaurantId: string;
  readonly cart: CartState;
  readonly dispatch: (action: CartAction) => void;
  /** Écran où aller une fois le cadeau ajouté (ex. le panier) ; rien pour rester sur place. */
  readonly then?: '/cart' | null;
}): void {
  const { rewardId, product, restaurantId, cart, dispatch, then = null } = input;
  if (needsChoice(product)) {
    router.navigate({
      pathname: '/r/[restaurantId]/p/[productId]',
      params: { restaurantId, productId: product.id, reward: rewardId },
    });
    return;
  }
  const sameRestaurant = cart.restaurantId === restaurantId;
  const units = sameRestaurant ? unitsOf(cart.lines, product.id) : 0;
  const gifts = sameRestaurant ? giftsOn(cart.rewards, product.id) : 0;
  if (units <= gifts) {
    dispatch({
      type: 'add',
      restaurantId,
      productId: product.id,
      quantity: 1,
      optionIds: [],
      note: null,
    });
  }
  dispatch({ type: 'addReward', reward: { rewardId, productId: product.id } });
  if (then) router.navigate(then);
}
