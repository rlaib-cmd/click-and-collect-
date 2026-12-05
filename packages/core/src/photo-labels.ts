/**
 * Photo de la story « Ambassadeur » reconnue sur le téléphone (lot 30, ADR 0039) : le téléphone
 * (ML Kit sur Android, Vision sur iOS) donne des étiquettes en anglais avec une confiance entre
 * 0 et 1 ; la photo est acceptée si l'une d'elles désigne de la nourriture ou une boisson avec
 * une confiance suffisante. Risque accepté : on ne vérifie pas qu'il s'agit d'un produit de
 * l'enseigne, seulement qu'on voit à manger ou à boire.
 */
export interface ImageLabel {
  readonly label: string;
  /** Confiance entre 0 et 1. */
  readonly confidence: number;
}

/** Confiance minimale d'une étiquette retenue. */
export const FOOD_LABEL_MIN_CONFIDENCE = 0.6;

/**
 * Mots qui désignent à manger ou à boire, en minuscules et sans accents. Une étiquette est
 * retenue si l'un de ses mots en fait partie (« Fast food », « french_fries », « Hot dog »…).
 * Couvre le vocabulaire des modèles de base des deux plateformes ; à vérifier sur appareil
 * (questions ouvertes de l'ADR 0039).
 */
export const FOOD_WORDS: ReadonlySet<string> = new Set([
  'food',
  'foods',
  'dish',
  'meal',
  'cuisine',
  'lunch',
  'dinner',
  'breakfast',
  'snack',
  'pizza',
  'burger',
  'hamburger',
  'cheeseburger',
  'sandwich',
  'fries',
  'chips',
  'hotdog',
  'taco',
  'burrito',
  'kebab',
  'wrap',
  'nugget',
  'nuggets',
  'chicken',
  'meat',
  'salad',
  'sushi',
  'noodle',
  'noodles',
  'pasta',
  'bread',
  'bun',
  'cake',
  'dessert',
  'pastry',
  'cookie',
  'donut',
  'doughnut',
  'icecream',
  'drink',
  'beverage',
  'soda',
  'juice',
  'coffee',
  'tea',
  'milkshake',
  'smoothie',
  'cocktail',
  'restaurant',
]);

/** Étiquettes composées dont aucun mot seul n'est assez parlant (« hot dog », « ice cream »). */
const FOOD_PHRASES: readonly string[] = ['hot dog', 'ice cream'];

/** « French_Fries » → « french fries » ; accents retirés. */
export function normalizeLabel(label: string): string {
  return label
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/** L'étiquette désigne-t-elle à manger ou à boire (sans tenir compte de la confiance) ? */
export function isFoodLabel(label: string): boolean {
  const normalized = normalizeLabel(label);
  if (FOOD_PHRASES.some((p) => ` ${normalized} `.includes(` ${p} `))) return true;
  return normalized.split(' ').some((word) => FOOD_WORDS.has(word));
}

export interface FoodPhotoVerdict {
  readonly accepted: boolean;
  /** Étiquettes retenues, de la plus sûre à la moins sûre (5 au plus). */
  readonly matched: readonly ImageLabel[];
}

/**
 * Verdict de la photo à partir des étiquettes du téléphone. Les valeurs hors bornes (confiance
 * non finie, négative ou supérieure à 1) sont ignorées.
 */
export function evaluateFoodLabels(
  labels: readonly ImageLabel[],
  minConfidence = FOOD_LABEL_MIN_CONFIDENCE,
): FoodPhotoVerdict {
  const matched = labels
    .filter(
      (l) =>
        Number.isFinite(l.confidence) &&
        l.confidence >= minConfidence &&
        l.confidence <= 1 &&
        isFoodLabel(l.label),
    )
    .sort((a, b) => b.confidence - a.confidence)
    .slice(0, 5);
  return { accepted: matched.length > 0, matched };
}
