import type { ImageProps } from 'expo-image';

/**
 * Réglages communs des photos (produits, cadeaux, logo) : cache mémoire et disque, partagé avec le
 * préchargement du lancement (mêmes adresses), et court fondu à l'arrivée d'une photo non encore
 * en cache — sans fondu quand elle y est déjà. Le cadre de la photo garde sa taille et son fond
 * pendant le chargement : rien ne saute.
 */
export const photoProps = {
  cachePolicy: 'memory-disk',
  transition: { duration: 150, skipOnCacheHit: 'all' },
} as const satisfies Pick<ImageProps, 'cachePolicy' | 'transition'>;
