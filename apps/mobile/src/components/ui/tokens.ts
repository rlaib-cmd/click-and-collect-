import type { Palette, ThemeStyle } from '@splash360/theme';
import { contrastRatio } from '@splash360/theme';
import type { TextStyle, ViewStyle } from 'react-native';

/**
 * Échelles communes de la proposition de design : espacements, rayons, ombres et police d'affichage.
 * Les couleurs viennent toujours de la palette de l'enseigne (`useTenant().palette`).
 */
export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;

export const radius = { sm: 12, md: 16, lg: 24, pill: 999 } as const;

/** Police condensée des titres et des grands chiffres (chargée dans `app/_layout.tsx`). */
export const DISPLAY_FONT = 'Anton_400Regular';

/**
 * Texte appuyé courant (cartes, lignes, titres de section, boutons) : police système en gras,
 * casse normale. `_style` garde la même signature que `displayText`.
 */
export function strongText(_style?: ThemeStyle): TextStyle {
  return { fontWeight: '800' };
}

/**
 * Police d'affichage, réservée au titre du produit à la une, aux grands chiffres (points, numéro
 * de commande) et aux titres d'écran ; majuscules si l'enseigne le demande.
 */
export function displayText(style: ThemeStyle): TextStyle {
  return {
    fontFamily: DISPLAY_FONT,
    fontWeight: '400',
    letterSpacing: 0.3,
    ...(style.uppercaseTitles ? { textTransform: 'uppercase' } : null),
  };
}

/** Ombre douce des cartes, dans la couleur du texte de la palette. */
export function softShadow(palette: Palette, depth: 1 | 2 = 1): ViewStyle {
  return {
    shadowColor: palette.text,
    shadowOpacity: palette.mode === 'dark' ? 0 : depth === 1 ? 0.06 : 0.1,
    shadowRadius: depth === 1 ? 12 : 20,
    shadowOffset: { width: 0, height: depth === 1 ? 4 : 8 },
    elevation: depth === 1 ? 2 : 4,
  };
}

/**
 * Bloc sombre (texte de la palette en fond) : la couleur de l'enseigne y sert d'accent si elle
 * reste lisible, sinon la couleur du fond.
 */
export function onInk(palette: Palette): string {
  return contrastRatio(palette.primary, palette.text) >= 4.5 ? palette.primary : palette.background;
}

/** Fond des écrans à cartes : gris neutre de la palette, les cartes restent sur le fond. */
export function pageBackground(palette: Palette): string {
  return palette.mode === 'dark' ? palette.background : palette.surface;
}

/** Fond des cartes posées sur `pageBackground`. */
export function cardBackground(palette: Palette): string {
  return palette.mode === 'dark' ? palette.surface : palette.background;
}
