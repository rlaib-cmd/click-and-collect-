import type { ImageLabel, RecognitionResult, RecognizedText } from './src/PhotoRecognition.types';
import PhotoRecognitionModule from './src/PhotoRecognitionModule';

export type { ImageLabel, RecognitionResult, RecognizedText } from './src/PhotoRecognition.types';

/**
 * Reconnaissance des photos sur le téléphone (lot 30, ADR 0039) : ML Kit sur Android, Vision sur
 * iOS. Ne lève jamais d'erreur : module absent → `unsupported`, échec → `failed`. Les réponses
 * du module natif sont contrôlées champ par champ.
 */
export const recognitionAvailable = PhotoRecognitionModule !== null;

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;

function toLabels(raw: unknown): ImageLabel[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((item: unknown) =>
    isRecord(item) &&
    typeof item.label === 'string' &&
    typeof item.confidence === 'number' &&
    Number.isFinite(item.confidence)
      ? [{ label: item.label, confidence: Math.min(1, Math.max(0, item.confidence)) }]
      : [],
  );
}

function toText(raw: unknown): RecognizedText {
  const lines =
    isRecord(raw) && Array.isArray(raw.lines)
      ? raw.lines.filter((l): l is string => typeof l === 'string')
      : [];
  const text = isRecord(raw) && typeof raw.text === 'string' ? raw.text : lines.join('\n');
  return { text, lines: lines.length > 0 ? lines : text.split('\n') };
}

/** Étiquettes de la photo (fichier local `file://…`). */
export async function labelImage(uri: string): Promise<RecognitionResult<ImageLabel[]>> {
  if (!PhotoRecognitionModule) return { ok: false, reason: 'unsupported' };
  try {
    return { ok: true, value: toLabels(await PhotoRecognitionModule.labelImage(uri)) };
  } catch {
    return { ok: false, reason: 'failed' };
  }
}

/** Texte de la photo (fichier local `file://…`). */
export async function recognizeText(uri: string): Promise<RecognitionResult<RecognizedText>> {
  if (!PhotoRecognitionModule) return { ok: false, reason: 'unsupported' };
  try {
    return { ok: true, value: toText(await PhotoRecognitionModule.recognizeText(uri)) };
  } catch {
    return { ok: false, reason: 'failed' };
  }
}
