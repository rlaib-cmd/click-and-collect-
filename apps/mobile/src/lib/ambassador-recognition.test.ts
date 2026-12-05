import { messages } from '@splash360/i18n';
import { describe, expect, it } from 'vitest';
import {
  amountInput,
  photoOutcome,
  ticketDateLooksRecent,
  ticketFields,
  ticketOutcome,
  type Receipt,
} from './ambassador';

const t = messages.ambassador;
const ID = '6f1c1c2e-0000-4000-8000-00000000000b';
/** 24/11/2026, 10 h à Paris. */
const NOW = new Date('2026-11-24T09:00:00Z');
const text = (value: string) => ({ ok: true as const, value: { text: value, lines: [] } });

describe('photo du produit reconnue sur le téléphone (lot 30)', () => {
  it('acceptée avec les étiquettes retenues, refusée sans nourriture', () => {
    expect(
      photoOutcome({
        ok: true,
        value: [
          { label: 'Sky', confidence: 0.9 },
          { label: 'Pizza', confidence: 0.8 },
        ],
      }),
    ).toEqual({ verdict: 'accepted', labels: [{ label: 'Pizza', confidence: 0.8 }] });
    expect(photoOutcome({ ok: true, value: [{ label: 'Car', confidence: 0.99 }] })).toEqual({
      verdict: 'rejected',
    });
    expect(photoOutcome({ ok: true, value: [] })).toEqual({ verdict: 'rejected' });
  });

  it('reconnaissance absente ou en échec : indisponible (le restaurant vérifiera)', () => {
    expect(photoOutcome({ ok: false, reason: 'unsupported' })).toEqual({ verdict: 'unavailable' });
    expect(photoOutcome({ ok: false, reason: 'failed' })).toEqual({ verdict: 'unavailable' });
  });
});

describe('ticket lu sur le téléphone (lot 30)', () => {
  it('ticket lisible et récent : à confirmer', () => {
    const r = ticketOutcome(text(`#22\n${ID}\n24 nov. 2026 a 12:41:03\nTOTAL TTC 12,30`), NOW);
    expect(r).toEqual({
      kind: 'read',
      ticket: { ticketId: ID, date: '2026-11-24', time: '12:41', totalCents: 1230 },
      summary: 'Ticket 6f1c1c2e… · 24/11/2026 à 12:41 · 12,30 €',
      confirmed: false,
    });
  });

  it('illisible : saisie pré-remplie avec le numéro fiscal et le total', () => {
    expect(
      ticketOutcome(text('24/11/2026\nTOTAL TTC 10,00\nTicket : T2611-c1907-00457'), NOW),
    ).toEqual({
      kind: 'failed',
      message: t.ticketUnreadable,
      prefill: { ref: 'T2611-C1907-00457', totalCents: 1000 },
    });
  });

  it('date trop ancienne ou future : refus, saisie possible', () => {
    for (const date of ['14/11/2026', '26/11/2026']) {
      const r = ticketOutcome(text(`${ID}\n${date}`), NOW);
      expect(r).toMatchObject({ kind: 'failed', message: t.ticketDateRejected(7) });
    }
  });

  it('module absent ou en échec : saisie du numéro et du montant', () => {
    for (const reason of ['unsupported', 'failed'] as const)
      expect(ticketOutcome({ ok: false, reason }, NOW)).toEqual({
        kind: 'failed',
        message: t.ticketPhotoError,
        prefill: { ref: null, totalCents: null },
      });
  });

  it('fenêtre de date indulgente (le serveur refait le contrôle exact)', () => {
    expect(ticketDateLooksRecent('2026-11-24', NOW)).toBe(true);
    expect(ticketDateLooksRecent('2026-11-16', NOW)).toBe(true);
    expect(ticketDateLooksRecent('2026-11-15', NOW)).toBe(false);
    expect(ticketDateLooksRecent('2026-11-25', NOW)).toBe(false);
  });

  it('montant pour le champ de saisie', () => {
    expect(amountInput(1000)).toBe('10,00');
    expect(amountInput(1205)).toBe('12,05');
  });
});

describe('fin de l’étape « ticket » (lot 30)', () => {
  const read: Receipt = {
    kind: 'read',
    ticket: { ticketId: ID, date: '2026-11-24', time: null, totalCents: null },
    summary: 'x',
    confirmed: true,
  };
  const base = { receipt: null, ticketQr: null, ticket: '', total: '' };

  it('ticket lu et confirmé : seuls les champs lus partent', () => {
    expect(ticketFields({ ...base, receipt: read })).toEqual({
      ok: true,
      fields: { ticketScan: read.ticket },
    });
    // Pas encore confirmé : il faut taper le numéro.
    expect(ticketFields({ ...base, receipt: { ...read, confirmed: false } })).toEqual({
      ok: false,
      error: t.invalidTicket,
    });
  });

  it('QR scanné : numéro et contenu brut, sans montant', () => {
    expect(ticketFields({ ...base, ticketQr: 'raw', ticket: 'BB-42' })).toEqual({
      ok: true,
      fields: { ticketRef: 'BB-42', ticketQr: 'raw' },
    });
  });

  it('saisie à la main : numéro et montant obligatoires', () => {
    expect(ticketFields({ ...base, ticket: 't2611-c1907-00457', total: '12,30' })).toEqual({
      ok: true,
      fields: { ticketRef: 'T2611-C1907-00457', ticketTotalCents: 1230 },
    });
    expect(ticketFields({ ...base, ticket: 'T2611', total: '' })).toEqual({
      ok: false,
      error: t.invalidTotal,
    });
    expect(ticketFields({ ...base, ticket: '#', total: '12' })).toEqual({
      ok: false,
      error: t.invalidTicket,
    });
  });
});
