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
/**
 * Part maximale de la hauteur de l'écran : au-delà, l'affiche est réduite (jamais rognée) pour
 * laisser « Commander » visible sans défiler.
 */
export const HERO_MAX_HEIGHT_SHARE = 0.62;
/**
 * Hauteur gardée pour le reste de l'écran (en-tête, bandeau club, retrait, bouton « Commander »,
 * barre d'onglets) : sur un petit téléphone, c'est elle qui limite l'affiche.
 */
export const HERO_RESERVED_HEIGHT = 300;
/** Largeur maximale du visuel (grands écrans, web) : au-delà, il est centré sur la couleur. */
export const HERO_MAX_WIDTH = 560;

/**
 * Cadre et image du visuel, adaptés à l'écran : l'affiche est toujours montrée en entier, à ses
 * propres proportions (`contain`). Le cadre prend toute la largeur (bornée) ; si l'affiche à
 * pleine largeur dépasse la hauteur permise, elle est réduite et centrée sur la couleur de
 * l'enseigne (bandes sur les côtés) au lieu d'être coupée.
 */
export function heroVisualSize(input: {
  readonly screenWidth: number;
  readonly screenHeight: number;
  /** Dimensions réelles de l'image, connues après chargement. */
  readonly image?: { readonly width: number; readonly height: number } | null;
}): {
  /** Cadre (pleine largeur bornée). */
  frame: { width: number; height: number };
  /** Image entière, centrée dans le cadre. */
  image: { width: number; height: number };
} {
  const { image } = input;
  const ratio =
    image && image.width > 0 && image.height > 0 ? image.width / image.height : DEFAULT_HERO_RATIO;
  const frameWidth = Math.max(0, Math.min(input.screenWidth, HERO_MAX_WIDTH));
  const screenHeight = Math.max(0, input.screenHeight);
  const maxHeight = Math.max(
    0,
    Math.min(screenHeight * HERO_MAX_HEIGHT_SHARE, screenHeight - HERO_RESERVED_HEIGHT),
  );
  const height = Math.min(frameWidth / ratio, maxHeight);
  const width = Math.min(frameWidth, height * ratio);
  return {
    frame: { width: Math.round(frameWidth), height: Math.round(height) },
    image: { width: Math.round(width), height: Math.round(height) },
  };
}
