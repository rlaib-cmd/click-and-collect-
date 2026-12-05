import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { PhotoRecognitionNative } from './src/PhotoRecognition.types';

/** Module natif simulé (null = absent : Expo Go, version web, ancienne version). */
const native: { current: PhotoRecognitionNative | null } = { current: null };
vi.mock('./src/PhotoRecognitionModule', () => ({
  get default() {
    return native.current;
  },
}));

const load = async () => {
  vi.resetModules();
  return import('./index');
};

describe('reconnaissance des photos sur le téléphone : enveloppe du module natif (lot 30)', () => {
  beforeEach(() => {
    native.current = null;
  });

  it('module absent : « unsupported », jamais d’erreur', async () => {
    const m = await load();
    expect(m.recognitionAvailable).toBe(false);
    expect(await m.labelImage('file:///photo.jpg')).toEqual({ ok: false, reason: 'unsupported' });
    expect(await m.recognizeText('file:///photo.jpg')).toEqual({
      ok: false,
      reason: 'unsupported',
    });
  });

  it('contrôle les étiquettes rendues par le module', async () => {
    native.current = {
      labelImage: vi.fn(() =>
        Promise.resolve([
          { label: 'Food', confidence: 0.9 },
          { label: 'Pizza', confidence: 1.2 },
          { label: 42, confidence: 0.5 },
          { label: 'Sky', confidence: Number.NaN },
          null,
        ]),
      ),
      recognizeText: vi.fn(() => Promise.resolve({})),
    };
    const m = await load();
    expect(m.recognitionAvailable).toBe(true);
    expect(await m.labelImage('file:///photo.jpg')).toEqual({
      ok: true,
      value: [
        { label: 'Food', confidence: 0.9 },
        { label: 'Pizza', confidence: 1 },
      ],
    });
    expect(native.current.labelImage).toHaveBeenCalledWith('file:///photo.jpg');
  });

  it('texte reconnu : lignes, ou texte découpé si les lignes manquent', async () => {
    native.current = {
      labelImage: vi.fn(() => Promise.resolve('pas un tableau')),
      recognizeText: vi
        .fn()
        .mockResolvedValueOnce({ text: 'A\nB', lines: ['A', 'B', 3] })
        .mockResolvedValueOnce({ text: 'C\nD' })
        .mockResolvedValueOnce({ lines: ['E'] }),
    };
    const m = await load();
    expect(await m.labelImage('x')).toEqual({ ok: true, value: [] });
    expect(await m.recognizeText('x')).toEqual({
      ok: true,
      value: { text: 'A\nB', lines: ['A', 'B'] },
    });
    expect(await m.recognizeText('x')).toEqual({
      ok: true,
      value: { text: 'C\nD', lines: ['C', 'D'] },
    });
    expect(await m.recognizeText('x')).toEqual({ ok: true, value: { text: 'E', lines: ['E'] } });
  });

  it('échec natif : « failed »', async () => {
    native.current = {
      labelImage: vi.fn(() => Promise.reject(new Error('ERR_RECOGNITION_FAILED'))),
      recognizeText: vi.fn(() => Promise.reject(new Error('ERR_IMAGE_UNREADABLE'))),
    };
    const m = await load();
    expect(await m.labelImage('x')).toEqual({ ok: false, reason: 'failed' });
    expect(await m.recognizeText('x')).toEqual({ ok: false, reason: 'failed' });
  });
});
