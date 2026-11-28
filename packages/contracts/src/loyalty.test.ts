import { describe, expect, it } from 'vitest';
import {
  loyaltyJoinRequestSchema,
  memberConsentsUpdateSchema,
  otpVerifyRequestSchema,
} from './loyalty';

const join = { name: 'Camille', email: 'c@example.fr', phone: null } as const;
const verify = { channel: 'sms', identifier: '+33600000001', code: '123456' } as const;
const mandatory = { acceptedTerms: true, acceptedLoyaltyRules: true, ageConfirmed: true } as const;

describe('consentements à l’inscription (ADR 0032)', () => {
  it('formulaire actuel complet, offres facultatives', () => {
    expect(loyaltyJoinRequestSchema.safeParse({ ...join, ...mandatory }).success).toBe(true);
    expect(
      loyaltyJoinRequestSchema.safeParse({
        ...join,
        ...mandatory,
        marketingSms: true,
        marketingEmail: false,
      }).success,
    ).toBe(true);
  });

  it('refuse l’inscription sans conditions générales', () => {
    expect(loyaltyJoinRequestSchema.safeParse({ ...join }).success).toBe(false);
    expect(
      loyaltyJoinRequestSchema.safeParse({ ...join, ...mandatory, acceptedTerms: false }).success,
    ).toBe(false);
  });

  it('refuse le formulaire actuel sans règlement du club ou sans l’âge', () => {
    const noRules = loyaltyJoinRequestSchema.safeParse({
      ...join,
      ...mandatory,
      acceptedLoyaltyRules: false,
    });
    expect(noRules.success).toBe(false);
    expect(noRules.error?.issues[0]?.path).toEqual(['acceptedLoyaltyRules']);
    expect(
      loyaltyJoinRequestSchema.safeParse({ ...join, acceptedTerms: true, marketingSms: true })
        .success,
    ).toBe(false);
    expect(
      otpVerifyRequestSchema.safeParse({ ...verify, ...mandatory, ageConfirmed: false }).success,
    ).toBe(false);
  });

  it('ancienne application : « acceptedTerms: true » seul reste accepté', () => {
    expect(loyaltyJoinRequestSchema.safeParse({ ...join, acceptedTerms: true }).success).toBe(true);
    expect(otpVerifyRequestSchema.safeParse({ ...verify, acceptedTerms: true }).success).toBe(true);
  });

  it('vérification du code sans création de compte : pas de consentement demandé', () => {
    expect(otpVerifyRequestSchema.safeParse(verify).success).toBe(true);
  });
});

describe('préférences de communication', () => {
  it('un canal à la fois, au moins un', () => {
    expect(memberConsentsUpdateSchema.safeParse({ marketingSms: false }).success).toBe(true);
    expect(memberConsentsUpdateSchema.safeParse({}).success).toBe(false);
    expect(memberConsentsUpdateSchema.safeParse({ marketingSms: 'oui' }).success).toBe(false);
    expect(memberConsentsUpdateSchema.safeParse({ terms: false }).success).toBe(false);
  });
});
