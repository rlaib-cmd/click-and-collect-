import { describe, expect, it } from 'vitest';
import {
  evaluateFoodLabels,
  FOOD_LABEL_MIN_CONFIDENCE,
  isFoodLabel,
  normalizeLabel,
} from './photo-labels';

describe('photo de la story reconnue sur le téléphone (lot 30)', () => {
  it('normalise les étiquettes des deux plateformes', () => {
    expect(normalizeLabel('French_Fries')).toBe('french fries');
    expect(normalizeLabel('  Fast-food ')).toBe('fast food');
    expect(normalizeLabel('Crème glacée')).toBe('creme glacee');
  });

  it('reconnaît la nourriture et les boissons', () => {
    for (const label of [
      'Food',
      'Fast food',
      'Pizza',
      'hamburger',
      'Sandwich',
      'french_fries',
      'Hot dog',
      'hotdog',
      'Ice cream',
      'Drink',
      'Soft drink',
      'Coffee',
      'Dessert',
      'Restaurant',
    ])
      expect(isFoodLabel(label), label).toBe(true);
  });

  it('ignore ce qui n’est pas à manger', () => {
    for (const label of ['Eiffel tower', 'Selfie', 'Car', 'Sky', 'Hotdogging', 'Teacher', 'Plate'])
      expect(isFoodLabel(label), label).toBe(false);
  });

  it('accepte une photo de burger, étiquettes triées et limitées à 5', () => {
    const verdict = evaluateFoodLabels([
      { label: 'Sky', confidence: 0.95 },
      { label: 'Food', confidence: 0.82 },
      { label: 'Hamburger', confidence: 0.91 },
      { label: 'Fries', confidence: 0.7 },
      { label: 'Drink', confidence: 0.65 },
      { label: 'Fast food', confidence: 0.61 },
      { label: 'Snack', confidence: 0.64 },
    ]);
    expect(verdict.accepted).toBe(true);
    expect(verdict.matched.map((l) => l.label)).toEqual([
      'Hamburger',
      'Food',
      'Fries',
      'Drink',
      'Snack',
    ]);
  });

  it('refuse sous le seuil de confiance ou sans étiquette de nourriture', () => {
    expect(evaluateFoodLabels([{ label: 'Food', confidence: 0.59 }]).accepted).toBe(false);
    expect(
      evaluateFoodLabels([{ label: 'Food', confidence: FOOD_LABEL_MIN_CONFIDENCE }]).accepted,
    ).toBe(true);
    expect(evaluateFoodLabels([{ label: 'Monument', confidence: 0.99 }])).toEqual({
      accepted: false,
      matched: [],
    });
    expect(evaluateFoodLabels([]).accepted).toBe(false);
  });

  it('ignore les confiances hors bornes et accepte un seuil réglable', () => {
    expect(evaluateFoodLabels([{ label: 'Pizza', confidence: Number.NaN }]).accepted).toBe(false);
    expect(evaluateFoodLabels([{ label: 'Pizza', confidence: 1.5 }]).accepted).toBe(false);
    expect(evaluateFoodLabels([{ label: 'Pizza', confidence: 0.4 }], 0.3).accepted).toBe(true);
  });
});
