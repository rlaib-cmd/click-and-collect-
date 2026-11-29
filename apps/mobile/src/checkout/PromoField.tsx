import { messages } from '@splash360/i18n';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Chip } from '@/components/Chip';
import { titleStyle } from '@/components/brand';
import { listSavedPromos } from '@/orders/promos';
import { useTenant } from '@/tenant/TenantProvider';
import { checkoutStyles } from './styles';

const t = messages.promo;

/** Code promo avant paiement (lot 11) : saisie libre ou code gardé dans « Mes codes promo ». */
export function PromoField({
  applied,
  notice,
  onApply,
}: {
  applied: string | null;
  notice: string | null;
  onApply: (code: string | null) => void;
}) {
  const { palette, radii, config, style: brand } = useTenant();
  const [input, setInput] = useState('');
  const [saved, setSaved] = useState<string[]>([]);
  useEffect(() => {
    void listSavedPromos(config.tenant.subdomain).then(setSaved);
  }, [config.tenant.subdomain]);
  return (
    <View style={checkoutStyles.section}>
      <Text style={[checkoutStyles.h2, titleStyle(brand), { color: palette.text }]}>{t.title}</Text>
      {applied ? (
        <View
          style={[styles.applied, { backgroundColor: palette.surface, borderRadius: radii.card }]}
        >
          <Text style={{ color: palette.text, fontWeight: '800', flex: 1 }}>
            {t.applied(applied)}
          </Text>
          <Pressable accessibilityRole="button" onPress={() => onApply(null)} style={styles.action}>
            <Text style={{ color: palette.accent, fontWeight: '700' }}>{t.remove}</Text>
          </Pressable>
        </View>
      ) : (
        <>
          <View style={styles.row}>
            <TextInput
              value={input}
              onChangeText={(v) => setInput(v.toUpperCase())}
              placeholder={t.placeholder}
              placeholderTextColor={palette.textMuted}
              autoCapitalize="characters"
              autoCorrect={false}
              accessibilityLabel={t.title}
              style={[
                checkoutStyles.input,
                styles.input,
                { borderColor: palette.border, color: palette.text },
              ]}
            />
            <Pressable
              accessibilityRole="button"
              disabled={input.trim().length < 3}
              onPress={() => onApply(input.trim())}
              style={[
                styles.button,
                {
                  backgroundColor: palette.loyalty,
                  borderRadius: radii.button,
                  opacity: input.trim().length < 3 ? 0.5 : 1,
                },
              ]}
            >
              <Text style={{ color: palette.onLoyalty, fontWeight: '800' }}>{t.apply}</Text>
            </Pressable>
          </View>
          {saved.length > 0 ? (
            <View style={styles.chips}>
              {saved.map((code) => (
                <Chip key={code} label={code} selected={false} onPress={() => onApply(code)} />
              ))}
            </View>
          ) : null}
        </>
      )}
      {notice ? (
        <Text style={{ color: palette.accent, fontWeight: '600' }} accessibilityRole="alert">
          {notice}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  input: { flex: 1, minWidth: 0, fontWeight: '700' },
  button: {
    minHeight: 48,
    paddingHorizontal: 18,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  applied: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    minHeight: 52,
  },
  action: { minHeight: 44, justifyContent: 'center' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
});
