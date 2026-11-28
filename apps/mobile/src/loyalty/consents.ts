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

/** Version de document « AAAA-MM-JJ » → « JJ/MM/AAAA ». */
export const formatVersion = (version: string) => formatFrenchDate(version) || version;

/** Horodatage d'acceptation → « JJ/MM/AAAA » à l'heure de Paris. */
export const formatAcceptedOn = (iso: string, timeZone = 'Europe/Paris') =>
  formatFrenchDate(localDate(new Date(iso), timeZone));
