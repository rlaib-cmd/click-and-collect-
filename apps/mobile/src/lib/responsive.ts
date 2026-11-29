/**
 * Tailles des photos selon l'écran : les maquettes sont faites pour un téléphone de 390 points
 * de large (iPhone 13 à 16). Un petit téléphone réduit les photos, une grande largeur (grand
 * téléphone, tablette, web) les agrandit, dans des bornes pour garder la mise en page.
 */
export const BASE_SCREEN_WIDTH = 390;
export const MIN_SCALE = 0.82;
export const MAX_SCALE = 1.35;
/** Au-delà, le contenu est centré dans une colonne : les photos n'y grandissent plus. */
export const MAX_CONTENT_WIDTH = 560;

export function screenScale(screenWidth: number): number {
  if (!Number.isFinite(screenWidth) || screenWidth <= 0) return 1;
  const width = Math.min(screenWidth, MAX_CONTENT_WIDTH);
  return Math.min(MAX_SCALE, Math.max(MIN_SCALE, width / BASE_SCREEN_WIDTH));
}

/** Taille de maquette (pour 390 points) ramenée à l'écran, arrondie au point. */
export function scaledSize(base: number, screenWidth: number): number {
  return Math.round(base * screenScale(screenWidth));
}
