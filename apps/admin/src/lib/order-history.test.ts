import { describe, expect, it } from 'vitest';
import { historyPath } from './order-history';

describe('historique des commandes (lot 27)', () => {
  const none = { q: '', status: '', restaurantId: '', from: '', to: '' };

  it('n’envoie que les filtres remplis, plus récentes d’abord', () => {
    expect(historyPath(none, 0)).toBe('/orders?sort=recent');
    expect(
      historyPath(
        { q: ' 1042 ', status: 'refunded', restaurantId: 'r1', from: '2026-11-01', to: '' },
        2,
      ),
    ).toBe('/orders?sort=recent&q=1042&status=refunded&restaurantId=r1&from=2026-11-01&page=2');
  });

  it('encode la recherche (e-mail, téléphone international)', () => {
    expect(historyPath({ ...none, q: '+33 6 12' }, 0)).toBe('/orders?sort=recent&q=%2B33+6+12');
  });
});
