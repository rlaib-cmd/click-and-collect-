import { messages } from '@splash360/i18n';
import { router } from 'expo-router';
import { Pressable, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { useTenant } from '@/tenant/TenantProvider';
import { checkoutStyles } from './styles';
import type { Contact } from './useCheckoutContact';

/**
 * Coordonnées du client (nom, téléphone, e-mail facultatif), offres, conditions de vente, et le
 * refus de la commande s'il y en a un.
 */
export function ContactForm({
  contact,
  onChange,
  marketing,
  onMarketingChange,
  terms,
  onTermsChange,
  error,
}: {
  contact: Contact;
  onChange: (contact: Contact) => void;
  marketing: boolean;
  onMarketingChange: (value: boolean) => void;
  terms: boolean;
  onTermsChange: (value: boolean) => void;
  error: string | null;
}) {
  const { palette } = useTenant();
  return (
    <View style={checkoutStyles.section}>
      <Text style={[checkoutStyles.h2, { color: palette.text }]}>{messages.checkout.contact}</Text>
      <Field
        label={messages.checkout.name}
        value={contact.name}
        onChange={(name) => onChange({ ...contact, name })}
        autoComplete="name"
      />
      <Field
        label={messages.checkout.phone}
        value={contact.phone}
        onChange={(phone) => onChange({ ...contact, phone })}
        autoComplete="tel"
        keyboard="phone-pad"
      />
      <Field
        label={messages.checkout.email}
        value={contact.email}
        onChange={(email) => onChange({ ...contact, email })}
        autoComplete="email"
        keyboard="email-address"
        hint={messages.checkout.emailHint}
      />
      <Toggle label={messages.checkout.marketing} value={marketing} onChange={onMarketingChange} />
      <Toggle label={messages.checkout.terms} value={terms} onChange={onTermsChange} />
      <Pressable accessibilityRole="link" onPress={() => router.push('/legal')} style={styles.link}>
        <Text style={{ color: palette.accent, textDecorationLine: 'underline' }}>
          {messages.checkout.readTerms}
        </Text>
      </Pressable>
      {error ? (
        <Text style={{ color: palette.accent }} accessibilityRole="alert">
          {error}
        </Text>
      ) : null}
    </View>
  );
}

/** Champ libellé ; `hint` s'affiche dessous et sert d'indication d'accessibilité. */
export function Field(props: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  autoComplete: 'name' | 'tel' | 'email';
  keyboard?: 'phone-pad' | 'email-address';
  hint?: string;
}) {
  const { palette } = useTenant();
  return (
    <View style={styles.field}>
      <Text style={{ color: palette.textMuted }}>{props.label}</Text>
      <TextInput
        value={props.value}
        onChangeText={props.onChange}
        autoComplete={props.autoComplete}
        keyboardType={props.keyboard ?? 'default'}
        autoCapitalize={props.autoComplete === 'name' ? 'words' : 'none'}
        accessibilityLabel={props.label}
        accessibilityHint={props.hint}
        style={[checkoutStyles.input, { borderColor: palette.border, color: palette.text }]}
      />
      {props.hint ? (
        <Text style={{ color: palette.textMuted, fontSize: 12 }}>{props.hint}</Text>
      ) : null}
    </View>
  );
}

/** Interrupteur avec son libellé, toute la ligne est touchable. */
export function Toggle({
  label,
  value,
  onChange,
}: {
  label: string;
  value: boolean;
  onChange: (v: boolean) => void;
}) {
  const { palette } = useTenant();
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityState={{ checked: value }}
      onPress={() => onChange(!value)}
      style={styles.toggle}
    >
      <Switch
        value={value}
        onValueChange={onChange}
        trackColor={{ true: palette.primary, false: palette.border }}
        thumbColor="#FFFFFF"
      />
      <Text style={{ color: palette.text, flex: 1 }}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  field: { gap: 4 },
  toggle: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 44 },
  link: { minHeight: 44, justifyContent: 'center' },
});
