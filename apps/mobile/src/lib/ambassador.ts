import {
  TICKET_PHOTO_MAX_AGE_DAYS,
  ticketRefSchema,
  type AmbassadorEntryDto,
  type TicketScan,
} from '@splash360/contracts';
import {
  evaluateFoodLabels,
  isReadableTicket,
  parseEuroAmount,
  parseTicketText,
} from '@splash360/core';
import type {
  ImageLabel,
  RecognitionResult,
  RecognizedText,
} from '../../modules/photo-recognition/src/PhotoRecognition.types';
import { formatPrice } from './format';
import { messages } from '@splash360/i18n';

/**
 * Ambassadeur (lot 15) : le compte à taguer s'affiche avec « @ », mais se copie SANS « @ » :
 * collé dans le sticker @Mention d'Instagram, un « @ » en trop empêche de trouver le compte
 * (retour du testeur Bills Burger).
 */
export const handleForCopy = (handle: string) => handle.trim().replace(/^@+/, '');

export const displayHandle = (handle: string) => `@${handleForCopy(handle)}`;

export type AmbassadorStep = 'intro' | 'ticket' | 'photo' | 'story' | 'sent';

/** Étape de la barre de progression (Ticket → Burger → Story). */
export function progressIndex(step: AmbassadorStep): number {
  if (step === 'ticket') return 0;
  if (step === 'photo') return 1;
  return step === 'story' || step === 'sent' ? 2 : -1;
}

/** « mer. 26 nov. à 09:00 » : date prévue du crédit, à l'heure de Paris. */
export function formatCreditDate(iso: string, timeZone = 'Europe/Paris'): string {
  const parts = new Intl.DateTimeFormat('fr-FR', {
    timeZone,
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date(iso));
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
  return `${get('weekday')} ${get('day')} ${get('month')} à ${get('hour')}:${get('minute')}`;
}

/** Étape lisible d'une participation, pour le client (lot 17). */
export function stageLabel(entry: AmbassadorEntryDto, brand: string): string {
  const s = messages.ambassador.stage;
  switch (entry.stage) {
    case 'mention_received':
      return entry.creditDueAt
        ? s.mention_received(entry.bonusPoints, formatCreditDate(entry.creditDueAt))
        : s.pending(brand);
    case 'credited':
      return s.credited(entry.bonusPoints);
    case 'rejected':
      return s.rejected;
    case 'to_review':
      return s.to_review;
    default:
      return s.pending(brand);
  }
}

/**
 * Photo du produit reconnue sur le téléphone (lot 30, ADR 0039) : acceptée (étiquettes retenues,
 * envoyées avec la participation), refusée (pas de nourriture : reprendre la photo), ou
 * reconnaissance indisponible (le restaurant vérifiera la photo).
 */
export type PhotoCheck =
  | { readonly verdict: 'accepted'; readonly labels: readonly ImageLabel[] }
  | { readonly verdict: 'rejected' }
  | { readonly verdict: 'unavailable' };

/** Verdict à partir du résultat de la reconnaissance (règle partagée avec le serveur). */
export function photoOutcome(result: RecognitionResult<ImageLabel[]>): PhotoCheck {
  if (!result.ok) return { verdict: 'unavailable' };
  const verdict = evaluateFoodLabels(result.value);
  return verdict.accepted
    ? { verdict: 'accepted', labels: verdict.matched }
    : { verdict: 'rejected' };
}

/** Message après la reconnaissance de la photo ; `blocking` : il faut reprendre la photo. */
export function photoFeedback(verdict: PhotoCheck['verdict']): {
  readonly text: string;
  readonly blocking: boolean;
} {
  const t = messages.ambassador;
  if (verdict === 'rejected') return { text: t.photoRejected, blocking: true };
  if (verdict === 'accepted') return { text: t.photoAccepted, blocking: false };
  return { text: t.photoCheckError, blocking: false };
}

/** Vérification du ticket photographié (lot 20) ; null pour un ticket scanné ou saisi. */
export function ticketCheckLabel(entry: AmbassadorEntryDto): string | null {
  const labels = messages.ambassador.ticketCheck;
  switch (entry.ticketCheck) {
    case 'verified':
    case 'pending':
    case 'not_found':
    case 'unpaid':
      return labels[entry.ticketCheck];
    default:
      return null;
  }
}

/**
 * « Ticket 6f1c1c2e… · 24/11/2026 à 12:41 · 12,30 € » : ce qui a été lu sur le ticket
 * (identifiant raccourci), à confirmer par le client.
 */
export function ticketReadSummary(read: TicketScan): string {
  const date = read.date.split('-').reverse().join('/');
  return messages.ambassador.ticketRead(
    read.ticketId.slice(0, 8),
    read.time ? `${date} à ${read.time}` : date,
    read.totalCents !== null ? formatPrice(read.totalCents) : null,
  );
}

/** Journée de Paris (AAAA-MM-JJ). */
const parisDay = (now: Date) =>
  new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Paris',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);

/**
 * Date lue plausible : ni future, ni plus ancienne que la limite (un jour de marge pour la
 * journée comptable coupée à 02:00). Le serveur refait le contrôle exact.
 */
export function ticketDateLooksRecent(date: string, now: Date): boolean {
  const days =
    (Date.parse(`${parisDay(now)}T00:00:00Z`) - Date.parse(`${date}T00:00:00Z`)) / 86_400_000;
  return days >= 0 && days <= TICKET_PHOTO_MAX_AGE_DAYS + 1;
}

/**
 * Ticket photographié (lot 30) : lu sur le téléphone, à confirmer par le client ; ou illisible
 * (il tape alors le numéro et le montant, pré-remplis avec ce qui a pu être lu).
 */
export type Receipt =
  | {
      readonly kind: 'read';
      readonly ticket: TicketScan;
      readonly summary: string;
      readonly confirmed: boolean;
    }
  | {
      readonly kind: 'failed';
      readonly message: string;
      readonly prefill: { readonly ref: string | null; readonly totalCents: number | null };
    };

/** Résultat de la lecture du ticket sur le téléphone. */
export function ticketOutcome(result: RecognitionResult<RecognizedText>, now: Date): Receipt {
  const t = messages.ambassador;
  if (!result.ok)
    return {
      kind: 'failed',
      message: t.ticketPhotoError,
      prefill: { ref: null, totalCents: null },
    };
  const read = parseTicketText(result.value.text);
  const prefill = { ref: read.fiscalNumber, totalCents: read.totalCents };
  if (!isReadableTicket(read)) return { kind: 'failed', message: t.ticketUnreadable, prefill };
  if (!ticketDateLooksRecent(read.date, now))
    return { kind: 'failed', message: t.ticketDateRejected(TICKET_PHOTO_MAX_AGE_DAYS), prefill };
  const ticket: TicketScan = {
    ticketId: read.ticketId,
    date: read.date,
    time: read.time,
    totalCents: read.totalCents,
  };
  return { kind: 'read', ticket, summary: ticketReadSummary(ticket), confirmed: false };
}

/** Montant en centimes → « 12,30 » pour le champ de saisie. */
export const amountInput = (cents: number) =>
  `${Math.floor(cents / 100)},${String(cents % 100).padStart(2, '0')}`;

/** Ticket de la participation, tel qu'envoyé au serveur (sans photo ni compte Instagram). */
export type TicketFields =
  | { readonly ticketScan: TicketScan }
  | { readonly ticketRef: string; readonly ticketQr: string }
  | { readonly ticketRef: string; readonly ticketTotalCents: number };

/**
 * Étape « ticket » terminée ? Ticket lu et confirmé, QR scanné, ou numéro et montant tapés
 * (lot 30 : sans lecture, le montant est obligatoire et le restaurant vérifie le ticket).
 */
export function ticketFields(input: {
  readonly receipt: Receipt | null;
  readonly ticketQr: string | null;
  readonly ticket: string;
  readonly total: string;
}):
  | { readonly ok: true; readonly fields: TicketFields }
  | { readonly ok: false; readonly error: string } {
  const t = messages.ambassador;
  if (input.receipt?.kind === 'read' && input.receipt.confirmed)
    return { ok: true, fields: { ticketScan: input.receipt.ticket } };
  const ref = ticketRefSchema.safeParse(input.ticket);
  if (!ref.success) return { ok: false, error: t.invalidTicket };
  if (input.ticketQr)
    return { ok: true, fields: { ticketRef: ref.data, ticketQr: input.ticketQr } };
  const totalCents = parseEuroAmount(input.total);
  if (totalCents === null) return { ok: false, error: t.invalidTotal };
  return { ok: true, fields: { ticketRef: ref.data, ticketTotalCents: totalCents } };
}
