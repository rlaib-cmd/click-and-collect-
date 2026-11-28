import { describe, expect, it } from 'vitest';
import { statusLabel, trackingView } from './tracking';

const at = (h: number) => `2026-11-28T${String(h).padStart(2, '0')}:00:00.000Z`;

describe('frise du suivi de commande', () => {
  it('franchit les étapes jusqu’au statut actuel, l’étape en cours en évidence', () => {
    const view = trackingView({
      mode: 'pickup',
      status: 'preparing',
      history: [
        { status: 'pending_payment', at: at(10) },
        { status: 'paid', at: at(11) },
        { status: 'preparing', at: at(12) },
      ],
    });
    expect(view.steps.map((s) => [s.label, s.state, s.at])).toEqual([
      ['Commande envoyée', 'done', at(11)],
      // La caisse a sauté « acceptée » : l'étape est franchie, sans heure.
      ['Acceptée par le restaurant', 'done', null],
      ['En préparation', 'current', at(12)],
      ['Prête à retirer', 'todo', null],
      ['Récupérée', 'todo', null],
    ]);
    expect(view.cancelled).toBe(false);
  });

  it('traite « confirmée » (à payer sur place) comme envoyée, et ajoute la livraison', () => {
    const view = trackingView({ mode: 'delivery', status: 'confirmed', history: [] });
    expect(view.steps.map((s) => s.label)).toEqual([
      'Commande envoyée',
      'Acceptée par le restaurant',
      'En préparation',
      'Prête',
      'En livraison',
      'Livrée',
    ]);
    expect(view.steps[0]?.state).toBe('current');
  });

  it('termine toutes les étapes une fois récupérée', () => {
    const view = trackingView({ mode: 'pickup', status: 'completed', history: [] });
    expect(view.steps.every((s) => s.state === 'done')).toBe(true);
  });

  it('garde les étapes franchies d’une commande annulée', () => {
    const view = trackingView({
      mode: 'pickup',
      status: 'cancelled',
      history: [
        { status: 'paid', at: at(11) },
        { status: 'accepted', at: at(11) },
        { status: 'cancelled', at: at(12) },
      ],
    });
    expect(view.cancelled).toBe(true);
    expect(view.steps.map((s) => s.state)).toEqual(['done', 'done', 'todo', 'todo', 'todo']);
  });

  it('attend le paiement avant toute étape', () => {
    const view = trackingView({ mode: 'pickup', status: 'pending_payment', history: [] });
    expect(view.awaitingPayment).toBe(true);
    expect(view.steps.every((s) => s.state === 'todo')).toBe(true);
  });

  it('libellé du ticket : « Prête à retirer » à emporter, statut sinon', () => {
    expect(statusLabel({ mode: 'pickup', status: 'ready' })).toBe('Prête à retirer');
    expect(statusLabel({ mode: 'pickup', status: 'cancelled' })).toBe('Annulée');
  });
});
