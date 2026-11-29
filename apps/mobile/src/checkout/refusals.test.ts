import { messages } from '@splash360/i18n';
import { describe, expect, it } from 'vitest';
import { issueText, placeErrorText, promoRefusal, rewardRefusal } from './refusals';

const refused = (code: string, ...issues: string[]) => ({
  code,
  issues: issues.map((c) => ({ code: c })),
});

describe('issueText', () => {
  it('donne le texte d’un problème connu', () => {
    expect(issueText('promo_expired')).toBe(messages.checkout.issue.promo_expired);
  });

  it('donne le message général pour un code inconnu', () => {
    expect(issueText('nouveau_code')).toBe(messages.checkout.issue.other);
  });
});

describe('rewardRefusal', () => {
  it('repère un cadeau refusé parmi les problèmes', () => {
    expect(
      rewardRefusal(refused('order_invalid', 'product_unavailable', 'insufficient_points')),
    ).toBe('insufficient_points');
    expect(rewardRefusal(refused('order_invalid', 'unknown_reward'))).toBe('unknown_reward');
  });

  it('ne repère rien sans problème de cadeau ou sans erreur', () => {
    expect(rewardRefusal(refused('order_invalid', 'promo_expired'))).toBeUndefined();
    expect(rewardRefusal(null)).toBeUndefined();
  });
});

describe('promoRefusal', () => {
  it('repère le premier problème de code promo', () => {
    expect(promoRefusal(refused('order_invalid', 'promo_expired', 'promo_invalid'))).toBe(
      'promo_expired',
    );
  });

  it('ne repère rien sans problème de code promo', () => {
    expect(promoRefusal(refused('order_invalid', 'insufficient_points'))).toBeUndefined();
    expect(promoRefusal(null)).toBeUndefined();
  });
});

describe('placeErrorText', () => {
  it('signale un créneau complet', () => {
    expect(placeErrorText(refused('slot_full'))).toBe(messages.checkout.slotFull);
  });

  it('reprend le premier problème connu du panier', () => {
    expect(placeErrorText(refused('order_invalid', 'inconnu', 'promo_expired'))).toBe(
      messages.checkout.issue.promo_expired,
    );
  });

  it('donne le message général d’une commande invalide sans problème connu', () => {
    expect(placeErrorText(refused('order_invalid', 'inconnu'))).toBe(messages.checkout.issue.other);
  });

  it('parle de réseau pour les autres erreurs', () => {
    expect(placeErrorText(refused('network'))).toBe(messages.tenant.networkError);
  });
});
