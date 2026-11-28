import { localDate } from '../lib/dates';
import { formatFrenchDate } from './profile';

/**
 * Cases de l'inscription au club (RGPD, ADR 0032) : trois obligatoires, deux offres facultatives,
 * toutes décochées au départ.
 */
export interface SignupChoices {
  readonly terms: boolean;
  readonly loyaltyRules: boolean;
  readonly age: boolean;
  readonly marketingSms: boolean;
  readonly marketingEmail: boolean;
}

export const NO_CHOICES: SignupChoices = {
  terms: false,
  loyaltyRules: false,
  age: false,
  marketingSms: false,
  marketingEmail: false,
};

/** Bouton « Créer mon compte » actif seulement avec les trois cases obligatoires. */
export function signupReady(c: SignupChoices): boolean {
  return c.terms && c.loyaltyRules && c.age;
}

/** Champs envoyés à l'adhésion ; null tant qu'une case obligatoire manque. */
export function signupConsentPayload(c: SignupChoices) {
  if (!signupReady(c)) return null;
  return {
    acceptedTerms: true,
    acceptedLoyaltyRules: true,
    ageConfirmed: true,
    marketingSms: c.marketingSms,
    marketingEmail: c.marketingEmail,
  } as const;
}

/** Sections de la page « Informations légales » ouvertes par les liens des cases. */
export type LegalSection = 'cgu' | 'fidelite' | 'confidentialite';

export const LEGAL_SECTIONS: readonly LegalSection[] = ['cgu', 'fidelite', 'confidentialite'];

export function legalSection(value: unknown): LegalSection | null {
  return LEGAL_SECTIONS.find((s) => s === value) ?? null;
}

export const legalHref = (section: LegalSection) =>
  ({ pathname: '/legal', params: { section } }) as const;

/**
 * Version de document « AAAA-MM-JJ » → « JJ/MM/AAAA » ; « AAAA-MM-JJ.2 » (deuxième publication du
 * jour, lot 27) → « JJ/MM/AAAA (2) ».
 */
export function formatVersion(version: string): string {
  const m = /^(\d{4}-\d{2}-\d{2})\.(\d+)$/.exec(version);
  if (m?.[1] && m[2]) {
    const date = formatFrenchDate(m[1]);
    return date ? `${date} (${m[2]})` : version;
  }
  return formatFrenchDate(version) || version;
}

/** Horodatage d'acceptation → « JJ/MM/AAAA » à l'heure de Paris. */
export const formatAcceptedOn = (iso: string, timeZone = 'Europe/Paris') =>
  formatFrenchDate(localDate(new Date(iso), timeZone));
