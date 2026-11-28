/**
 * Consentements du membre du club (RGPD, ADR 0032) : acceptations obligatoires à l'inscription,
 * offres par SMS et par e-mail facultatives, preuve horodatée (article 7.1) et retrait aussi simple
 * que l'accord (article 7.3). Règles pures, partagées par le serveur et l'application.
 */

/**
 * Versions des documents et des formulations acceptés. Changer un document (conditions générales,
 * règlement du club, politique de confidentialité) ou la formulation d'une case : nouvelle date
 * ici ; les acceptations déjà enregistrées gardent la version qu'elles portaient.
 */
export const TERMS_VERSION = '2026-11-29';
export const LOYALTY_RULES_VERSION = '2026-11-29';
export const PRIVACY_POLICY_VERSION = '2026-11-29';
export const MARKETING_CONSENT_VERSION = '2026-11-29';

/** Âge minimal du consentement numérique en France (loi Informatique et libertés, art. 45). */
export const DIGITAL_CONSENT_AGE = 15;

export type ConsentKind =
  /** Conditions générales d'utilisation et de vente. */
  | 'terms'
  /** Règlement du programme de fidélité. */
  | 'loyalty_rules'
  /** Déclaration « J'ai 15 ans ou plus ». */
  | 'age'
  /** Information sur le traitement des données affichée (pas un consentement : une preuve d'information). */
  | 'privacy_notice'
  /** Offres et promotions par SMS (facultatif). */
  | 'marketing_sms'
  /** Offres et promotions par e-mail (facultatif). */
  | 'marketing_email';

export const CONSENT_KINDS: readonly ConsentKind[] = [
  'terms',
  'loyalty_rules',
  'age',
  'privacy_notice',
  'marketing_sms',
  'marketing_email',
];

/**
 * Où le choix a été fait : inscription, inscription depuis une ancienne version de l'application
 * (une seule case « règlement du club et conditions générales »), écran Compte, ou commande.
 */
export type ConsentSource = 'signup' | 'signup_legacy' | 'account' | 'checkout';

export const CONSENT_VERSIONS: Readonly<Record<ConsentKind, string>> = {
  terms: TERMS_VERSION,
  loyalty_rules: LOYALTY_RULES_VERSION,
  age: TERMS_VERSION,
  privacy_notice: PRIVACY_POLICY_VERSION,
  marketing_sms: MARKETING_CONSENT_VERSION,
  marketing_email: MARKETING_CONSENT_VERSION,
};

/**
 * Documents légaux qu'une enseigne publie au back-office (lot 27, ADR 0033) : conditions
 * générales, règlement du club, politique de confidentialité.
 */
export type LegalDocumentKind = 'terms' | 'loyalty_rules' | 'privacy';

export const LEGAL_DOCUMENT_KINDS: readonly LegalDocumentKind[] = [
  'terms',
  'loyalty_rules',
  'privacy',
];

/** Versions par défaut : celles des textes d'attente, tant que l'enseigne n'a rien publié. */
export const DEFAULT_DOCUMENT_VERSIONS: Readonly<Record<LegalDocumentKind, string>> = {
  terms: TERMS_VERSION,
  loyalty_rules: LOYALTY_RULES_VERSION,
  privacy: PRIVACY_POLICY_VERSION,
};

const VERSION = /^(\d{4}-\d{2}-\d{2})(?:\.(\d{1,3}))?$/;

/** Version de document valide : date de publication « AAAA-MM-JJ », suivie de « .N » au besoin. */
export function isDocumentVersion(value: string): boolean {
  return VERSION.test(value);
}

/**
 * Version d'une nouvelle publication : la date du jour (heure de Paris) ; si la version
 * précédente porte déjà cette date (deux publications le même jour), « AAAA-MM-JJ.2 », « .3 »…
 * Deux textes différents n'ont ainsi jamais la même version.
 */
export function nextDocumentVersion(previous: string | null, today: string): string {
  const m = previous ? VERSION.exec(previous) : null;
  if (!m || m[1] !== today) return today;
  return `${today}.${Number(m[2] ?? '1') + 1}`;
}

/**
 * Versions enregistrées avec les consentements : celles des documents publiés par l'enseigne,
 * sinon celles des textes d'attente. La case « 15 ans ou plus » et les offres gardent la version
 * de leur formulation (constantes).
 */
export function consentVersions(published: {
  readonly [K in LegalDocumentKind]?: string | undefined;
}): Readonly<Record<ConsentKind, string>> {
  return {
    ...CONSENT_VERSIONS,
    terms: published.terms ?? TERMS_VERSION,
    loyalty_rules: published.loyalty_rules ?? LOYALTY_RULES_VERSION,
    privacy_notice: published.privacy ?? PRIVACY_POLICY_VERSION,
  };
}

/** Une ligne du journal des consentements (ajout seulement, jamais modifiée). */
export interface ConsentRecord {
  readonly kind: ConsentKind;
  readonly granted: boolean;
  readonly documentVersion: string;
  readonly source: ConsentSource;
}

export interface ConsentLogEntry extends ConsentRecord {
  /** Horodatage ISO 8601 de l'enregistrement. */
  readonly recordedAt: string;
}

/** Acceptations envoyées à l'inscription (champs absents : ancienne version de l'application). */
export interface SignupConsents {
  readonly acceptedTerms: true;
  readonly acceptedLoyaltyRules?: boolean | undefined;
  readonly ageConfirmed?: boolean | undefined;
  readonly marketingSms?: boolean | undefined;
  readonly marketingEmail?: boolean | undefined;
}

/**
 * Formulaire actuel (lot RGPD) : il envoie toujours le règlement du club et l'âge. Une ancienne
 * application n'envoie que `acceptedTerms` ; elle reste acceptée (compatibilité des versions
 * installées).
 */
export function isLegacySignup(input: SignupConsents): boolean {
  return (
    input.acceptedLoyaltyRules === undefined &&
    input.ageConfirmed === undefined &&
    input.marketingSms === undefined &&
    input.marketingEmail === undefined
  );
}

/**
 * Inscription recevable : conditions générales acceptées et, avec le formulaire actuel, règlement
 * du club accepté et âge déclaré. Les offres restent facultatives.
 */
export function signupConsentsComplete(input: {
  readonly acceptedTerms?: boolean | undefined;
  readonly acceptedLoyaltyRules?: boolean | undefined;
  readonly ageConfirmed?: boolean | undefined;
  readonly marketingSms?: boolean | undefined;
  readonly marketingEmail?: boolean | undefined;
}): boolean {
  if (input.acceptedTerms !== true) return false;
  if (isLegacySignup({ ...input, acceptedTerms: true })) return true;
  return input.acceptedLoyaltyRules === true && input.ageConfirmed === true;
}

const record = (
  kind: ConsentKind,
  granted: boolean,
  source: ConsentSource,
  versions: Readonly<Record<ConsentKind, string>> = CONSENT_VERSIONS,
): ConsentRecord => ({
  kind,
  granted,
  documentVersion: versions[kind],
  source,
});

/**
 * Lignes à journaliser à l'inscription. L'ancienne case unique valait « règlement du club et
 * conditions générales » : conditions et règlement acceptés, offres refusées, ni âge ni information
 * (non affichés par ces versions).
 */
export function signupConsentRecords(
  input: SignupConsents,
  /** Versions des documents de l'enseigne (`consentVersions`) ; défaut : textes d'attente. */
  versions: Readonly<Record<ConsentKind, string>> = CONSENT_VERSIONS,
): ConsentRecord[] {
  const r = (kind: ConsentKind, granted: boolean, source: ConsentSource) =>
    record(kind, granted, source, versions);
  if (isLegacySignup(input)) {
    return [
      r('terms', true, 'signup_legacy'),
      r('loyalty_rules', true, 'signup_legacy'),
      r('marketing_sms', false, 'signup_legacy'),
      r('marketing_email', false, 'signup_legacy'),
    ];
  }
  return [
    r('terms', true, 'signup'),
    r('loyalty_rules', input.acceptedLoyaltyRules === true, 'signup'),
    r('age', input.ageConfirmed === true, 'signup'),
    r('privacy_notice', true, 'signup'),
    r('marketing_sms', input.marketingSms === true, 'signup'),
    r('marketing_email', input.marketingEmail === true, 'signup'),
  ];
}

/** Dernier choix par type (le journal est trié peu importe l'ordre ; le plus récent gagne). */
export function latestConsents(
  log: readonly ConsentLogEntry[],
): Partial<Record<ConsentKind, ConsentLogEntry>> {
  const latest: Partial<Record<ConsentKind, ConsentLogEntry>> = {};
  for (const entry of log) {
    const known = latest[entry.kind];
    if (!known || entry.recordedAt >= known.recordedAt) latest[entry.kind] = entry;
  }
  return latest;
}

export interface ConsentState {
  /** Date d'acceptation des conditions générales ; null si aucune trace (compte plus ancien). */
  readonly termsAcceptedAt: string | null;
  readonly termsVersion: string | null;
  readonly loyaltyRulesAcceptedAt: string | null;
  readonly loyaltyRulesVersion: string | null;
  readonly marketingSms: boolean;
  readonly marketingEmail: boolean;
}

/** État actuel lisible à partir du journal : sans trace, les offres sont refusées. */
export function consentState(log: readonly ConsentLogEntry[]): ConsentState {
  const latest = latestConsents(log);
  const accepted = (kind: ConsentKind) => (latest[kind]?.granted ? latest[kind] : undefined);
  return {
    termsAcceptedAt: accepted('terms')?.recordedAt ?? null,
    termsVersion: accepted('terms')?.documentVersion ?? null,
    loyaltyRulesAcceptedAt: accepted('loyalty_rules')?.recordedAt ?? null,
    loyaltyRulesVersion: accepted('loyalty_rules')?.documentVersion ?? null,
    marketingSms: latest.marketing_sms?.granted === true,
    marketingEmail: latest.marketing_email?.granted === true,
  };
}

/**
 * Préférences de communication modifiées par le membre : seules les valeurs qui changent sont
 * journalisées (un retrait ou un accord = une ligne), avec la source donnée.
 */
export function preferenceChanges(
  current: Pick<ConsentState, 'marketingSms' | 'marketingEmail'>,
  update: {
    readonly marketingSms?: boolean | undefined;
    readonly marketingEmail?: boolean | undefined;
  },
  source: ConsentSource = 'account',
): ConsentRecord[] {
  const changes: ConsentRecord[] = [];
  if (update.marketingSms !== undefined && update.marketingSms !== current.marketingSms)
    changes.push(record('marketing_sms', update.marketingSms, source));
  if (update.marketingEmail !== undefined && update.marketingEmail !== current.marketingEmail)
    changes.push(record('marketing_email', update.marketingEmail, source));
  return changes;
}
