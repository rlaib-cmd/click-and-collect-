import { describe, expect, it } from 'vitest';
import { scaledSize, screenScale } from './responsive';

describe('tailles des photos selon l’écran', () => {
  it('garde la maquette à 390 points, réduit sur un petit téléphone, agrandit sur un grand', () => {
    expect(scaledSize(150, 390)).toBe(150);
    expect(scaledSize(150, 360)).toBe(138);
    expect(scaledSize(150, 430)).toBe(165);
  });

  it('reste dans des bornes : très petit écran, tablette, web, valeur absurde', () => {
    expect(screenScale(280)).toBe(0.82);
    expect(screenScale(1024)).toBe(1.35);
    expect(screenScale(500)).toBeCloseTo(500 / 390, 5);
    expect(screenScale(5000)).toBe(screenScale(560));
    expect(screenScale(0)).toBe(1);
    expect(screenScale(Number.NaN)).toBe(1);
  });
});
