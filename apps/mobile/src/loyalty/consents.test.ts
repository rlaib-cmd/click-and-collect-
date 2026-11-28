import { describe, expect, it } from 'vitest';
import {
  NO_CHOICES,
  formatAcceptedOn,
  formatVersion,
  legalSection,
  signupConsentPayload,
  signupReady,
} from './consents';

describe('cases de l’inscription (ADR 0032)', () => {
  it('toutes décochées au départ : bouton inactif', () => {
    expect(Object.values(NO_CHOICES).every((v) => v === false)).toBe(true);
    expect(signupReady(NO_CHOICES)).toBe(false);
    expect(signupConsentPayload(NO_CHOICES)).toBeNull();
  });

  it('les trois cases obligatoires suffisent, les offres restent facultatives', () => {
    const ready = { ...NO_CHOICES, terms: true, loyaltyRules: true, age: true };
    expect(signupReady({ ...ready, age: false })).toBe(false);
    expect(signupReady({ ...ready, loyaltyRules: false })).toBe(false);
    expect(signupReady({ ...ready, terms: false })).toBe(false);
    expect(signupConsentPayload(ready)).toEqual({
      acceptedTerms: true,
      acceptedLoyaltyRules: true,
      ageConfirmed: true,
      marketingSms: false,
      marketingEmail: false,
    });
    expect(signupConsentPayload({ ...ready, marketingSms: true })?.marketingSms).toBe(true);
  });

  it('sections de la page légale et dates', () => {
    expect(legalSection('fidelite')).toBe('fidelite');
    expect(legalSection('autre')).toBeNull();
    expect(legalSection(undefined)).toBeNull();
    expect(formatVersion('2026-11-29')).toBe('29/11/2026');
    expect(formatVersion('2026-12-02.2')).toBe('02/12/2026 (2)');
    expect(formatAcceptedOn('2026-11-29T23:30:00.000Z')).toBe('30/11/2026');
  });
});
