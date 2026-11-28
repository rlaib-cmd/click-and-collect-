import { messages } from '@splash360/i18n';
import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { legalHref, type LegalSection, type SignupChoices } from '@/loyalty/consents';
import { useTenant } from '@/tenant/TenantProvider';
import { Icon } from './icons';

const t = messages.consents;

/** Case à cocher accessible (rôle « checkbox », état coché annoncé), zone tactile ≥ 44 points. */
export function Checkbox({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (value: boolean) => void;
}) {
  const { palette } = useTenant();
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked }}
      accessibilityLabel={label}
      onPress={() => onChange(!checked)}
      hitSlop={4}
      style={styles.checkbox}
    >
      <View
        style={[
          styles.box,
          {
            borderColor: checked ? palette.primary : palette.textMuted,
            backgroundColor: checked ? palette.primary : palette.surface,
          },
        ]}
      >
        {checked ? <Icon name="check" color={palette.onPrimary} size={18} /> : null}
      </View>
      <Text style={[styles.label, { color: palette.text }]}>{label}</Text>
    </Pressable>
  );
}

function ReadLink({ section, label }: { section: LegalSection; label: string }) {
  const { palette } = useTenant();
  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={label}
      onPress={() => router.push(legalHref(section))}
      hitSlop={4}
      style={styles.read}
    >
      <Text style={{ color: palette.accent, fontWeight: '600', textDecorationLine: 'underline' }}>
        {t.read}
      </Text>
    </Pressable>
  );
}

/**
 * Consentements de l'inscription au club (RGPD, ADR 0032) : trois cases obligatoires avec le lien
 * vers chaque document, l'information sur les données, puis les offres par SMS et par e-mail,
 * facultatives et séparées. Rien n'est coché par défaut.
 */
export function SignupConsents({
  value,
  onChange,
}: {
  value: SignupChoices;
  onChange: (next: SignupChoices) => void;
}) {
  const { palette, config } = useTenant();
  const brand = config.tenant.name;
  const set = (key: keyof SignupChoices) => (checked: boolean) =>
    onChange({ ...value, [key]: checked });
  return (
    <View style={styles.group}>
      <View style={styles.row}>
        <Checkbox label={t.terms} checked={value.terms} onChange={set('terms')} />
        <ReadLink section="cgu" label={t.termsLink} />
      </View>
      <View style={styles.row}>
        <Checkbox
          label={t.loyaltyRules}
          checked={value.loyaltyRules}
          onChange={set('loyaltyRules')}
        />
        <ReadLink section="fidelite" label={t.loyaltyRulesLink} />
      </View>
      <Checkbox label={t.age} checked={value.age} onChange={set('age')} />

      <Text style={[styles.info, { color: palette.textMuted }]}>{t.privacy(brand)}</Text>
      <Pressable
        accessibilityRole="link"
        onPress={() => router.push(legalHref('confidentialite'))}
        style={styles.privacyLink}
      >
        <Text style={{ color: palette.accent, textDecorationLine: 'underline', fontSize: 13 }}>
          {t.privacyLink}
        </Text>
      </Pressable>

      <Text style={[styles.optional, { color: palette.textMuted }]}>{t.optional}</Text>
      <Checkbox
        label={t.marketingSms(brand)}
        checked={value.marketingSms}
        onChange={set('marketingSms')}
      />
      <Checkbox
        label={t.marketingEmail(brand)}
        checked={value.marketingEmail}
        onChange={set('marketingEmail')}
      />
      <Text style={[styles.info, { color: palette.textMuted }]}>{t.marketingHint}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  group: { gap: 4 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  checkbox: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 44 },
  box: {
    width: 24,
    height: 24,
    borderRadius: 6,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: { flex: 1, fontSize: 15 },
  read: { minHeight: 44, minWidth: 44, alignItems: 'center', justifyContent: 'center' },
  info: { fontSize: 13, lineHeight: 18, marginTop: 4 },
  privacyLink: { minHeight: 44, justifyContent: 'center' },
  optional: { fontSize: 13, fontWeight: '700', marginTop: 8, textTransform: 'uppercase' },
});
