/**
 * Ticket de caisse lu sur le téléphone (lot 30, ADR 0039) : la reconnaissance de texte du
 * téléphone (ML Kit sur Android, Vision sur iOS) rend le texte brut du ticket ; on en tire
 * l'identifiant Splash360 de la vente, la date, l'heure et le total. Seuls ces champs partent au
 * serveur, qui les contrôle de nouveau et vérifie la vente dans l'export Splash360 (ADR 0025).
 *
 * Disposition d'un ticket Splash360 (ADR 0025) : nom et adresse, « #22 », juste en dessous
 * l'UUID seul sur sa ligne (`ticket_id`), puis « 25 nov. 2026 a 19:04:27 », le mode, les
 * articles, « TOTAL TTC 10,00 », la TVA, « REGLEMENT : CB 10,00 EUR » ; en bas, le numéro fiscal
 * « Ticket : T2611-c1907-00457 » (à ne pas confondre avec l'identifiant).
 */
export interface TicketText {
  /** `ticket_id` Splash360 (UUID, en minuscules). */
  readonly ticketId: string | null;
  /** Date du ticket (AAAA-MM-JJ). */
  readonly date: string | null;
  /** Heure du ticket (HH:MM). */
  readonly time: string | null;
  /** Total TTC payé, en centimes. */
  readonly totalCents: number | null;
  /** Numéro fiscal « T2611-C1907-00457 » : pré-remplit la saisie si l'identifiant est illisible. */
  readonly fiscalNumber: string | null;
}

/** Ticket utilisable tel quel : identifiant et date lus (heure et total facultatifs). */
export type ReadableTicketText = TicketText & { readonly ticketId: string; readonly date: string };

/** Montant maximal plausible d'un ticket (10 000 €), en centimes. */
export const MAX_TICKET_TOTAL_CENTS = 1_000_000;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const UUID_IN_TEXT =
  /(?<![0-9a-f])[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}(?![0-9a-f])/;

/** Confusions de lecture courantes dans un identifiant hexadécimal. */
const fixConfusions = (value: string) =>
  value
    .replace(/[Oo]/g, '0')
    .replace(/[IiLl|!]/g, '1')
    .replace(/[Ss]/g, '5')
    .replace(/[Zz]/g, '2');

/** Tirets typographiques (–, —, −…) lus à la place du trait d'union. */
const normalizeDashes = (value: string) => value.replace(/[‐-―−]/g, '-');

/**
 * Identifiant lu → UUID strict en minuscules ; null sinon. Espaces et retours à la ligne retirés ;
 * si le résultat n'est pas un UUID, seules les confusions O/o → 0 et I/l → 1 sont corrigées, et
 * le résultat n'est gardé que s'il est un UUID.
 */
export function cleanTicketId(raw: string): string | null {
  const compact = normalizeDashes(raw).replace(/\s+/g, '');
  const value = compact.toLowerCase();
  if (UUID.test(value)) return value;
  const fixed = compact.replace(/[Oo]/g, '0').replace(/[Il]/g, '1').toLowerCase();
  return UUID.test(fixed) ? fixed : null;
}

/** Date du calendrier réelle (refuse 2026-02-30). */
export function isCalendarDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

/** Premier identifiant de vente trouvé dans une ligne (ou deux lignes accolées). */
function findTicketId(lines: readonly string[]): string | null {
  const attempts: ((line: string) => string | null)[] = [
    (line) => UUID_IN_TEXT.exec(line.replace(/\s+/g, '').toLowerCase())?.[0] ?? null,
    (line) => UUID_IN_TEXT.exec(fixConfusions(line.replace(/\s+/g, '')).toLowerCase())?.[0] ?? null,
    // Traits d'union perdus : 32 caractères hexadécimaux seuls sur la ligne.
    (line) => {
      const hex = fixConfusions(line.replace(/[\s-]+/g, '')).toLowerCase();
      return /^[0-9a-f]{32}$/.test(hex)
        ? `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
        : null;
    },
  ];
  const candidates = [
    ...lines,
    // UUID imprimé (ou lu) sur deux lignes.
    ...lines.slice(1).map((line, i) => `${lines[i] ?? ''}${line}`),
  ];
  for (const attempt of attempts)
    for (const line of candidates) {
      const found = attempt(line);
      if (found) return found;
    }
  return null;
}

/** Mois abrégés imprimés par la caisse (« 25 nov. 2026 »), sans accents. */
function monthNumber(word: string): number | null {
  if (word.startsWith('juin')) return 6;
  if (word.startsWith('juil')) return 7;
  const months = ['jan', 'fev', 'mar', 'avr', 'mai', null, null, 'aou', 'sep', 'oct', 'nov', 'dec'];
  const index = months.indexOf(word.slice(0, 3));
  return index >= 0 ? index + 1 : null;
}

const pad = (n: number) => String(n).padStart(2, '0');

/** Date d'une ligne (« 25 nov. 2026 », « 25/11/2026 », « 25.11.26 », « 2026-11-25 ») ; null sinon. */
function dateInLine(line: string): string | null {
  const text = line
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase();
  const found: string[] = [];
  const named = /(?<!\d)(\d{1,2})(?:er)?\s*([a-z]{3,9})\.?\s*(\d{4})(?!\d)/.exec(text);
  if (named?.[1] && named[2] && named[3]) {
    const month = monthNumber(named[2]);
    if (month) found.push(`${named[3]}-${pad(month)}-${pad(Number(named[1]))}`);
  }
  const numeric = /(?<!\d)(\d{1,2})[/.-](\d{1,2})[/.-](\d{4}|\d{2})(?!\d)/.exec(text);
  if (numeric?.[1] && numeric[2] && numeric[3]) {
    const year = numeric[3].length === 2 ? `20${numeric[3]}` : numeric[3];
    found.push(`${year}-${pad(Number(numeric[2]))}-${pad(Number(numeric[1]))}`);
  }
  const iso = /(?<!\d)(\d{4})-(\d{2})-(\d{2})(?!\d)/.exec(text);
  if (iso) found.push(iso[0]);
  return found.find(isCalendarDate) ?? null;
}

/** Heure d'une ligne (« 19:04:27 », « 19h04 ») ; null sinon. */
function timeInLine(line: string): string | null {
  const m = /(?<!\d)([01]?\d|2[0-3])\s?[:hH]\s?([0-5]\d)(?::[0-5]\d)?(?!\d)/.exec(line);
  return m?.[1] && m[2] ? `${pad(Number(m[1]))}:${m[2]}` : null;
}

/** Montants d'une ligne, en centimes (« 10,00 », « 1 234,50 », « 12.30 € »). */
export function amountsInLine(line: string): number[] {
  const amounts: number[] = [];
  const re = /(?<![\d,.])(\d{1,3}(?:[  .]\d{3})+|\d{1,6})\s?[,.]\s?(\d{2})(?![\d])/g;
  for (const m of line.matchAll(re)) {
    const euros = Number((m[1] ?? '').replace(/[  .]/g, ''));
    const value = euros * 100 + Number(m[2]);
    if (value <= MAX_TICKET_TOTAL_CENTS) amounts.push(value);
  }
  return amounts;
}

const TOTAL_LINE = /\b(total|net\s*a\s*payer|a\s*payer)\b/;
const NOT_TOTAL = /\b(sous|ht|tva|remise|articles?)\b/;
const PAYMENT_LINE = /\b(reglement|cb|carte|especes|paiement)\b/;

/** Total TTC : ligne « TOTAL (TTC) » (montant sur la ligne ou la suivante), sinon le règlement. */
function findTotal(lines: readonly string[]): number | null {
  const plain = lines.map((l) =>
    l
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .toLowerCase(),
  );
  const amountAt = (i: number) =>
    amountsInLine(lines[i] ?? '').at(-1) ?? amountsInLine(lines[i + 1] ?? '')[0] ?? null;
  const totals = plain
    .map((l, i) => ({ l, i }))
    .filter(({ l }) => TOTAL_LINE.test(l) && !NOT_TOTAL.test(l));
  const preferred = [...totals.filter(({ l }) => /\bttc\b/.test(l)), ...totals];
  for (const { i } of preferred) {
    const amount = amountAt(i);
    if (amount !== null) return amount;
  }
  for (const [i, l] of plain.entries()) {
    if (!PAYMENT_LINE.test(l)) continue;
    const amount = amountsInLine(lines[i] ?? '').at(-1);
    if (amount !== undefined) return amount;
  }
  return null;
}

/** Numéro fiscal NF525 « Ticket : T2611-c1907-00457 », en majuscules. */
function findFiscalNumber(lines: readonly string[]): string | null {
  for (const line of lines) {
    const m = /ticket\s*(?:n[°o]?)?\s*[:#]?\s*(T[0-9A-Z]{2,}(?:-[0-9A-Z]+)+)/i.exec(line);
    if (m?.[1]) return m[1].toUpperCase().slice(0, 40);
  }
  return null;
}

/** Lit les champs du ticket dans le texte reconnu par le téléphone. */
export function parseTicketText(text: string): TicketText {
  const lines = normalizeDashes(text)
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  let date: string | null = null;
  let time: string | null = null;
  for (const line of lines) {
    date = dateInLine(line);
    if (date) {
      time = timeInLine(line);
      break;
    }
  }
  if (date && !time) {
    for (const line of lines) {
      time = timeInLine(line);
      if (time) break;
    }
  }
  return {
    ticketId: findTicketId(lines),
    date,
    time,
    totalCents: findTotal(lines),
    fiscalNumber: findFiscalNumber(lines),
  };
}

/** Identifiant et date lus : le ticket peut être vérifié auprès de la caisse. */
export function isReadableTicket(ticket: TicketText): ticket is ReadableTicketText {
  return ticket.ticketId !== null && ticket.date !== null;
}

/**
 * Montant tapé par le client (« 12,30 », « 12.3 », « 12 € ») → centimes ; null s'il n'est pas
 * valable (vide, nul, plus de deux décimales, au-delà de 10 000 €).
 */
export function parseEuroAmount(input: string): number | null {
  const m = /^\s*(\d{1,5})(?:\s?[,.]\s?(\d{1,2}))?\s*(?:€|eur)?\s*$/i.exec(input);
  if (!m?.[1]) return null;
  const value = Number(m[1]) * 100 + Number((m[2] ?? '0').padEnd(2, '0'));
  return value > 0 && value <= MAX_TICKET_TOTAL_CENTS ? value : null;
}
