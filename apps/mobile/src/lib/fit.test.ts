import { describe, expect, it } from 'vitest';
import { QR_MAX, QR_MIN, fitQrSize } from './fit';

describe('taille du QR code de Ma carte', () => {
  it('occupe la hauteur restante, entre le minimum et le maximum', () => {
    expect(fitQrSize(560, 360)).toBe(200);
    expect(fitQrSize(900, 360)).toBe(QR_MAX);
    expect(fitQrSize(400, 360)).toBe(QR_MIN);
  });

  it('prend le maximum tant que la hauteur n’est pas mesurée', () => {
    expect(fitQrSize(0, 360)).toBe(QR_MAX);
  });
});
