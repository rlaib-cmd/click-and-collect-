/** Étiquette d'image donnée par le téléphone (ML Kit ou Vision), en anglais. */
export interface ImageLabel {
  readonly label: string;
  /** Confiance entre 0 et 1. */
  readonly confidence: number;
}

/** Texte reconnu sur une image, ligne par ligne. */
export interface RecognizedText {
  readonly text: string;
  readonly lines: readonly string[];
}

/**
 * Résultat d'une reconnaissance : `unsupported` quand le module natif est absent (version web,
 * Expo Go, ancienne version de l'application), `failed` quand la reconnaissance a échoué.
 */
export type RecognitionResult<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly reason: 'unsupported' | 'failed' };

/** Fonctions exposées par le module natif `PhotoRecognition` (Kotlin et Swift). */
export interface PhotoRecognitionNative {
  labelImage(uri: string): Promise<unknown>;
  recognizeText(uri: string): Promise<unknown>;
}
