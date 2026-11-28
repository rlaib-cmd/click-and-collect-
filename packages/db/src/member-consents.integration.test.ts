import { consentState, preferenceChanges, signupConsentRecords } from '@splash360/core';
import { afterAll, describe, expect, it } from 'vitest';
import { createSql } from './client';
import { createPostgresMemberConsentStore } from './member-consents';

/** Nécessite DATABASE_URL sur une base migrée et chargée avec supabase/seed.sql. */
const url = process.env.DATABASE_URL;
const BELLA = '00000000-0000-4000-8000-000000000001';
const GREEN = '00000000-0000-4000-8000-000000000002';

describe.skipIf(!url)('Consentements des membres (ADR 0032)', () => {
  const sql = createSql(url ?? '', { max: 2 });
  const consents = createPostgresMemberConsentStore(sql);
  const member = `membre-consent-${Date.now()}`;
  const other = `${member}-b`;
  // Les lignes anonymisées par le dernier test restent : sans membre, elles ne gênent personne.
  afterAll(async () => {
    await sql`delete from public.loyalty_member_consents where member_id in ${sql([member, other])}`;
    await sql.end();
  });

  it('journalise l’inscription puis le retrait, l’état actuel suit le dernier choix', async () => {
    await consents.record(
      BELLA,
      member,
      signupConsentRecords({
        acceptedTerms: true,
        acceptedLoyaltyRules: true,
        ageConfirmed: true,
        marketingSms: true,
      }),
    );
    const before = consentState(await consents.current(BELLA, member));
    expect(before).toMatchObject({ marketingSms: true, marketingEmail: false });
    expect(before.termsAcceptedAt).not.toBeNull();

    await consents.record(BELLA, member, preferenceChanges(before, { marketingSms: false }));
    expect(consentState(await consents.current(BELLA, member)).marketingSms).toBe(false);
    const history = await consents.history(BELLA, member);
    expect(history).toHaveLength(7);
    expect(history.at(-1)).toMatchObject({
      kind: 'marketing_sms',
      granted: false,
      source: 'account',
    });
  });

  it('cloisonné par enseigne et lisible pour plusieurs membres', async () => {
    await consents.record(GREEN, member, signupConsentRecords({ acceptedTerms: true }));
    await consents.record(BELLA, other, signupConsentRecords({ acceptedTerms: true }));
    const green = await consents.current(GREEN, member);
    expect(green).toHaveLength(4);
    expect(green.every((e) => e.source === 'signup_legacy')).toBe(true);
    const many = await consents.currentForMembers(BELLA, [member, other, 'inconnu']);
    expect(many.get(member)).toHaveLength(6);
    expect(many.get(other)).toHaveLength(4);
    expect(many.has('inconnu')).toBe(false);
    expect(await consents.currentForMembers(BELLA, [])).toEqual(new Map());
  });

  it('l’effacement du compte anonymise la preuve, pour cette enseigne seulement', async () => {
    expect(await consents.forgetMember(BELLA, member)).toBe(7);
    expect(await consents.current(BELLA, member)).toEqual([]);
    expect(await consents.current(GREEN, member)).toHaveLength(4);
    expect(await consents.history(BELLA, other)).toHaveLength(4);
  });

  it('refuse toute modification d’une ligne du journal', async () => {
    await expect(
      sql`update public.loyalty_member_consents set granted = true
          where tenant_id = ${BELLA} and member_id = ${other}`,
    ).rejects.toThrow(/ajout seul/);
  });
});
