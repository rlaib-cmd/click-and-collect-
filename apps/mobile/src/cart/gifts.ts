import { messages } from '@splash360/i18n';
import { formatPrice } from '../lib/format';

/**
 * Articles offerts par ligne (lot 28) : chaque cadeau offre une unité de son produit, sur la
 * première ligne de ce produit qui a encore une unité libre, dans l'ordre des lignes, comme le
 * calcul du serveur. Sert au panier (lignes du panier) et au récapitulatif (lignes du devis).
 */
export function giftUnitsByLine(
  rewards: readonly { readonly productId: string }[],
  lines: readonly { readonly productId: string; readonly quantity: number }[],
): number[] {
  const free = lines.map((l) => l.quantity);
  const units = lines.map(() => 0);
  for (const g of rewards) {
    const i = lines.findIndex((l, j) => l.productId === g.productId && (free[j] ?? 0) > 0);
    if (i < 0) continue;
    free[i] = (free[i] ?? 0) - 1;
    units[i] = (units[i] ?? 0) + 1;
  }
  return units;
}

/**
 * Articles offerts d'une ligne de commande déjà passée, tels que le serveur les a enregistrés ;
 * un ancien serveur ne donne que `gift` (un article).
 */
export function orderLineGiftUnits(line: {
  readonly gift: boolean;
  readonly giftUnits?: number;
}): number {
  return line.giftUnits || (line.gift ? 1 : 0);
}

/** Prix affiché d'une ligne : « Offert » quand tous ses articles sont des cadeaux. */
export function linePriceLabel(giftUnits: number, quantity: number, totalCents: number): string {
  return giftUnits >= quantity ? messages.gift.offered : formatPrice(totalCents);
}
