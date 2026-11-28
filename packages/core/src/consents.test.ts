import { describe, expect, it } from 'vitest';
import {
  CONSENT_KINDS,
  CONSENT_VERSIONS,
  MARKETING_CONSENT_VERSION,
  TERMS_VERSION,
  DEFAULT_DOCUMENT_VERSIONS,
  LOYALTY_RULES_VERSION,
  PRIVACY_POLICY_VERSION,
  consentState,
  consentVersions,
  isDocumentVersion,
  isLegacySignup,
  nextDocumentVersion,
  latestConsents,
  preferenceChanges,
  signupConsentRecords,
  signupConsentsComplete,
  type ConsentLogEntry,
} from './consents';

const entry = (
  kind: ConsentLogEntry['kind'],
  granted: boolean,
  recordedAt: string,
  source: ConsentLogEntry['source'] = 'signup',
): ConsentLogEntry => ({
  kind,
  granted,
  recordedAt,
  source,
  documentVersion: CONSENT_VERSIONS[kind],
});

describe('inscription : cases obligatoires', () => {
  it('formulaire actuel : conditions, règlement et âge obligatoires', () => {
    const all = { acceptedTerms: true, acceptedLoyaltyRules: true, ageConfirmed: true } as const;
    expect(signupConsentsComplete(all)).toBe(true);
    expect(signupConsentsComplete({ ...all, acceptedLoyaltyRules: false })).toBe(false);
    expect(signupConsentsComplete({ ...all, ageConfirmed: false })).toBe(false);
    expect(signupConsentsComplete({ ...all, acceptedTerms: false })).toBe(false);
    expect(signupConsentsComplete({ acceptedLoyaltyRules: true, ageConfirmed: true })).toBe(false);
  });

  it('les offres sont facultatives', () => {
    const base = { acceptedTerms: true, acceptedLoyaltyRules: true, ageConfirmed: true } as const;
    expect(signupConsentsComplete({ ...base, marketingSms: false, marketingEmail: false })).toBe(
      true,
    );
    expect(signupConsentsComplete({ ...base, marketingSms: true })).toBe(true);
  });

  it('une case d’offre cochée sans le règlement et l’âge n’est pas un ancien formulaire', () => {
    expect(isLegacySignup({ acceptedTerms: true, marketingSms: true })).toBe(false);
    expect(signupConsentsComplete({ acceptedTerms: true, marketingSms: true })).toBe(false);
  });

  it('ancienne application : « acceptedTerms » seul reste accepté', () => {
    expect(isLegacySignup({ acceptedTerms: true })).toBe(true);
    expect(signupConsentsComplete({ acceptedTerms: true })).toBe(true);
  });
});

describe('journal à l’inscription', () => {
  it('formulaire actuel : une ligne par case, offres non cochées refusées', () => {
    const rows = signupConsentRecords({
      acceptedTerms: true,
      acceptedLoyaltyRules: true,
      ageConfirmed: true,
      marketingSms: true,
    });
    expect(rows.map((r) => [r.kind, r.granted])).toEqual([
      ['terms', true],
      ['loyalty_rules', true],
      ['age', true],
      ['privacy_notice', true],
      ['marketing_sms', true],
      ['marketing_email', false],
    ]);
    expect(rows.every((r) => r.source === 'signup')).toBe(true);
    expect(rows[0]?.documentVersion).toBe(TERMS_VERSION);
    expect(rows[4]?.documentVersion).toBe(MARKETING_CONSENT_VERSION);
  });

  it('ancienne case unique : conditions et règlement acceptés, offres refusées', () => {
    const rows = signupConsentRecords({ acceptedTerms: true });
    expect(rows.map((r) => [r.kind, r.granted, r.source])).toEqual([
      ['terms', true, 'signup_legacy'],
      ['loyalty_rules', true, 'signup_legacy'],
      ['marketing_sms', false, 'signup_legacy'],
      ['marketing_email', false, 'signup_legacy'],
    ]);
  });

  it('chaque type a une version de document', () => {
    for (const kind of CONSENT_KINDS) expect(CONSENT_VERSIONS[kind]).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});

describe('état actuel et retrait', () => {
  const log = [
    entry('terms', true, '2026-11-29T10:00:00.000Z'),
    entry('marketing_sms', true, '2026-11-29T10:00:00.000Z'),
    entry('marketing_email', false, '2026-11-29T10:00:00.000Z'),
    entry('marketing_sms', false, '2026-11-30T08:00:00.000Z', 'account'),
  ];

  it('le choix le plus récent l’emporte, quel que soit l’ordre du journal', () => {
    expect(latestConsents([...log].reverse()).marketing_sms?.granted).toBe(false);
    expect(consentState(log)).toEqual({
      termsAcceptedAt: '2026-11-29T10:00:00.000Z',
      termsVersion: TERMS_VERSION,
      loyaltyRulesAcceptedAt: null,
      loyaltyRulesVersion: null,
      marketingSms: false,
      marketingEmail: false,
    });
  });

  it('sans trace : aucune date, offres refusées', () => {
    expect(consentState([])).toMatchObject({
      termsAcceptedAt: null,
      marketingSms: false,
      marketingEmail: false,
    });
  });

  it('seuls les changements sont journalisés, avec la source « account »', () => {
    const now = { marketingSms: false, marketingEmail: true };
    expect(preferenceChanges(now, { marketingSms: false, marketingEmail: true })).toEqual([]);
    expect(preferenceChanges(now, {})).toEqual([]);
    expect(preferenceChanges(now, { marketingSms: true, marketingEmail: false })).toEqual([
      {
        kind: 'marketing_sms',
        granted: true,
        documentVersion: MARKETING_CONSENT_VERSION,
        source: 'account',
      },
      {
        kind: 'marketing_email',
        granted: false,
        documentVersion: MARKETING_CONSENT_VERSION,
        source: 'account',
      },
    ]);
  });
});

describe('documents légaux publiés par l’enseigne (lot 27)', () => {
  it('versionne par date de publication, puis .2, .3 le même jour', () => {
    expect(nextDocumentVersion(null, '2026-12-02')).toBe('2026-12-02');
    expect(nextDocumentVersion('2026-11-29', '2026-12-02')).toBe('2026-12-02');
    expect(nextDocumentVersion('2026-12-02', '2026-12-02')).toBe('2026-12-02.2');
    expect(nextDocumentVersion('2026-12-02.2', '2026-12-02')).toBe('2026-12-02.3');
    expect(nextDocumentVersion('2026-12-02.9', '2026-12-03')).toBe('2026-12-03');
    // Première publication le jour même de la version du texte d'attente : jamais confondues.
    expect(nextDocumentVersion(DEFAULT_DOCUMENT_VERSIONS.terms, TERMS_VERSION)).toBe(
      `${TERMS_VERSION}.2`,
    );
    expect(isDocumentVersion('2026-12-02.12')).toBe(true);
    expect(isDocumentVersion('v2')).toBe(false);
  });

  it('enregistre les versions publiées par l’enseigne, sinon celles des textes d’attente', () => {
    const versions = consentVersions({ terms: '2026-12-02', privacy: '2026-12-03.2' });
    expect(versions).toMatchObject({
      terms: '2026-12-02',
      loyalty_rules: LOYALTY_RULES_VERSION,
      privacy_notice: '2026-12-03.2',
      age: TERMS_VERSION,
      marketing_sms: MARKETING_CONSENT_VERSION,
    });
    const records = signupConsentRecords(
      {
        acceptedTerms: true,
        acceptedLoyaltyRules: true,
        ageConfirmed: true,
        marketingSms: false,
        marketingEmail: false,
      },
      versions,
    );
    const byKind = Object.fromEntries(records.map((r) => [r.kind, r.documentVersion]));
    expect(byKind).toMatchObject({
      terms: '2026-12-02',
      loyalty_rules: LOYALTY_RULES_VERSION,
      privacy_notice: '2026-12-03.2',
    });
    expect(consentVersions({})).toEqual(CONSENT_VERSIONS);
    expect(consentVersions({}).privacy_notice).toBe(PRIVACY_POLICY_VERSION);
  });
});
