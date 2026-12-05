import { describe, expect, it } from 'vitest';
import {
  amountsInLine,
  cleanTicketId,
  isCalendarDate,
  isReadableTicket,
  parseEuroAmount,
  parseTicketText,
} from './ticket-text';

/** Identifiants de vente factices (aucun identifiant réel dans le dépôt). */
const ID = '6f1c1c2e-0000-4000-8000-00000000000b';

/** Ticket de caisse Splash360 tel que lu proprement (disposition de l'ADR 0025). */
const CLEAN = `CHICKEN STREET SIEGE
12 rue de la Paix
75002 Paris
#22
${ID}
25 nov. 2026 a 19:04:27
*** SUR PLACE ***
1 Menu Tenders            8,50
1 Coca 33cl               1,50
TOTAL TTC                10,00
TVA 10%     HT 9,09   TVA 0,91
REGLEMENT : CB 10,00 EUR
Ticket : T2611-c1907-00457
Caisse : 1907
(NF525) Splash360 1.4.13`;

describe('lecture du ticket sur le téléphone (lot 30)', () => {
  it('ticket propre : identifiant, date, heure, total et numéro fiscal', () => {
    const read = parseTicketText(CLEAN);
    expect(read).toEqual({
      ticketId: ID,
      date: '2026-11-25',
      time: '19:04',
      totalCents: 1000,
      fiscalNumber: 'T2611-C1907-00457',
    });
    expect(isReadableTicket(read)).toBe(true);
  });

  it('lecture bruitée : majuscules, confusions O/0 et l/1, tirets typographiques', () => {
    const noisy = `BELLA PIZZA
# 22
6F1C1C2E–OOOO–4OOO–8OOO–OOOOOOOOOOOb
25 Nov. 2026 à 19:04
TOTAL TTC 23,40 €`;
    expect(parseTicketText(noisy)).toMatchObject({
      ticketId: ID,
      date: '2026-11-25',
      time: '19:04',
      totalCents: 2340,
    });
    const ones = parseTicketText('6f1c1c2e-0000-4000-8000-0000000000l1\n01/12/2026');
    expect(ones.ticketId).toBe('6f1c1c2e-0000-4000-8000-000000000011');
  });

  it('identifiant coupé sur deux lignes, ou sans traits d’union', () => {
    expect(parseTicketText(`#22\n6f1c1c2e-0000-4000-\n8000-00000000000b\n24/11/2026`).ticketId).toBe(
      ID,
    );
    expect(parseTicketText('6f1c1c2e 0000 4000 8000 00000000000b').ticketId).toBe(ID);
    expect(parseTicketText('6f1c1c2e000040008000 00000000000b').ticketId).toBe(ID);
  });

  it('ne prend jamais le numéro fiscal ni le numéro de commande pour l’identifiant', () => {
    const read = parseTicketText(`#22\n25 nov. 2026 a 12:00\nTicket : T2611-c1907-00457`);
    expect(read.ticketId).toBeNull();
    expect(read.fiscalNumber).toBe('T2611-C1907-00457');
    expect(isReadableTicket(read)).toBe(false);
    // Identifiant trop long ou trop court : refusé plutôt que deviné.
    expect(parseTicketText('6f1c1c2e-0000-4000-8000-00000000000bb').ticketId).toBeNull();
    expect(parseTicketText('6f1c1c2e-0000-4000-8000-00000000000').ticketId).toBeNull();
  });

  it('dates : abrégées, numériques jj/mm/aaaa, jj.mm.aa, ISO ; date impossible ignorée', () => {
    expect(parseTicketText('Le 3 janv. 2027').date).toBe('2027-01-03');
    expect(parseTicketText('1er févr. 2027').date).toBe('2027-02-01');
    expect(parseTicketText('14 juil. 2026').date).toBe('2026-07-14');
    expect(parseTicketText('2 juin 2026').date).toBe('2026-06-02');
    expect(parseTicketText('15 août 2026').date).toBe('2026-08-15');
    expect(parseTicketText('9 déc. 2026').date).toBe('2026-12-09');
    expect(parseTicketText('24/11/2026 12:41').date).toBe('2026-11-24');
    expect(parseTicketText('24.11.26').date).toBe('2026-11-24');
    expect(parseTicketText('2026-11-24').date).toBe('2026-11-24');
    expect(parseTicketText('31/02/2026').date).toBeNull();
    expect(parseTicketText('25 truc 2026').date).toBeNull();
    expect(parseTicketText('Ouvert 7j/7').date).toBeNull();
  });

  it('heure : sur la ligne de la date, sinon ailleurs ; « 19h04 » accepté', () => {
    expect(parseTicketText('24/11/2026\nHeure 19h04').time).toBe('19:04');
    expect(parseTicketText('24/11/2026 9:05').time).toBe('09:05');
    expect(parseTicketText('24/11/2026').time).toBeNull();
    expect(parseTicketText('24/11/2026 25:61').time).toBeNull();
    // Sans date, l'heure n'est pas cherchée.
    expect(parseTicketText('12:41').time).toBeNull();
  });

  it('total : virgule ou point, montant sur la ligne suivante, milliers, règlement en secours', () => {
    expect(parseTicketText('TOTAL TTC\n12.30').totalCents).toBe(1230);
    expect(parseTicketText('Sous-total 9,00\nTOTAL HT 8,18\nTotal TTC 9,00').totalCents).toBe(900);
    expect(parseTicketText('NET A PAYER 1 234,50 EUR').totalCents).toBe(123450);
    expect(parseTicketText('Total : 1.234,50').totalCents).toBe(123450);
    expect(parseTicketText('TVA 0,91\nREGLEMENT : CB 10,00 EUR').totalCents).toBe(1000);
    expect(parseTicketText('Espèces 5,00').totalCents).toBe(500);
  });

  it('total absent ou illisible : null, le ticket reste lisible avec identifiant et date', () => {
    const read = parseTicketText(`${ID}\n24/11/2026 12:41\nTOTAL TTC\nMerci !`);
    expect(read.totalCents).toBeNull();
    expect(isReadableTicket(read)).toBe(true);
    expect(parseTicketText('TOTAL TTC 99999,00').totalCents).toBeNull();
  });

  it('texte vide ou sans rapport : rien n’est lu', () => {
    expect(parseTicketText('')).toEqual({
      ticketId: null,
      date: null,
      time: null,
      totalCents: null,
      fiscalNumber: null,
    });
    expect(isReadableTicket(parseTicketText('Bonjour\nMerci de votre visite'))).toBe(false);
  });

  it('montants d’une ligne', () => {
    expect(amountsInLine('1 Menu 8,50  x2 17,00')).toEqual([850, 1700]);
    expect(amountsInLine('Caisse : 1907')).toEqual([]);
  });
});

describe('identifiant de vente et date (contrôles partagés avec le serveur)', () => {
  it('nettoie l’identifiant', () => {
    expect(cleanTicketId(` ${ID.toUpperCase()} `)).toBe(ID);
    expect(cleanTicketId('6f1c1c2e-OOOO-4OOO-8OOO-OOOOOOOOOOlb')).toBe(
      '6f1c1c2e-0000-4000-8000-00000000001b',
    );
    expect(cleanTicketId('T2611-c1907-00457')).toBeNull();
  });

  it('dates réelles du calendrier', () => {
    expect(isCalendarDate('2026-11-24')).toBe(true);
    expect(isCalendarDate('2026-02-30')).toBe(false);
    expect(isCalendarDate('24/11/2026')).toBe(false);
  });
});

describe('montant tapé par le client', () => {
  it('accepte virgule, point, euro, sans décimales', () => {
    expect(parseEuroAmount('12,30')).toBe(1230);
    expect(parseEuroAmount('12.3')).toBe(1230);
    expect(parseEuroAmount(' 12 € ')).toBe(1200);
    expect(parseEuroAmount('9,05 EUR')).toBe(905);
  });

  it('refuse vide, zéro, trop de décimales, trop grand', () => {
    for (const bad of ['', 'abc', '0', '0,00', '12,345', '10001', '-5'])
      expect(parseEuroAmount(bad), bad).toBeNull();
  });
});
