import type { MenuDto, ProductDto } from '@splash360/contracts';
import { heroProduct } from './featured';

/**
 * Haut de l'accueil (ADR 0035) : le visuel de campagne publié par l'enseigne, sinon le produit à
 * la une (comportement d'avant). Module pur.
 */
export type HomeHero =
  | { readonly kind: 'visual'; readonly url: string }
  | { readonly kind: 'product'; readonly product: ProductDto | null };

export function homeHero(
  heroImageUrl: string | null | undefined,
  menu: MenuDto | undefined,
): HomeHero {
  const url = heroImageUrl?.trim();
  return url ? { kind: 'visual', url } : { kind: 'product', product: heroProduct(menu) };
}

/** Proportions (largeur / hauteur) supposées tant que l'image n'est pas chargée : 1320 × 1718. */
export const DEFAULT_HERO_RATIO = 1320 / 1718;
/** Part maximale de la hauteur de l'écran : « Commander » reste visible sans défiler. */
export const HERO_MAX_HEIGHT_SHARE = 0.55;
/** Largeur maximale du visuel (grands écrans, web) : au-delà, il est centré sur la couleur. */
export const HERO_MAX_WIDTH = 560;

/**
 * Cadre du visuel : toute la largeur (bornée), à ses propres proportions, hauteur plafonnée ; au
 * plafond, l'image est rognée en haut et en bas (`cover`, centrée).
 */
export function heroVisualSize(input: {
  readonly screenWidth: number;
  readonly screenHeight: number;
  /** Dimensions réelles de l'image, connues après chargement. */
  readonly image?: { readonly width: number; readonly height: number } | null;
}): { width: number; height: number } {
  const { image } = input;
  const ratio =
    image && image.width > 0 && image.height > 0 ? image.width / image.height : DEFAULT_HERO_RATIO;
  const width = Math.max(0, Math.min(input.screenWidth, HERO_MAX_WIDTH));
  const height = Math.min(width / ratio, Math.max(0, input.screenHeight) * HERO_MAX_HEIGHT_SHARE);
  return { width: Math.round(width), height: Math.round(height) };
}
