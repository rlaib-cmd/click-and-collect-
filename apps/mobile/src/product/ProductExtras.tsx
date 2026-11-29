import { messages } from '@splash360/i18n';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { titleStyle } from '@/components/brand';
import { cardBackground } from '@/components/ui';
import { useTenant } from '@/tenant/TenantProvider';
import { productStyles } from './styles';

/** Instructions pour la cuisine (200 caractères au plus). */
export function NoteCard({ note, onChange }: { note: string; onChange: (note: string) => void }) {
  const { palette, style: brand } = useTenant();
  return (
    <View
      style={[
        productStyles.group,
        productStyles.groupCard,
        { backgroundColor: cardBackground(palette), borderColor: palette.border },
      ]}
    >
      <Text style={[productStyles.groupTitle, titleStyle(brand), { color: palette.text }]}>
        {messages.product.instructions}
      </Text>
      <TextInput
        value={note}
        onChangeText={onChange}
        maxLength={200}
        placeholder={messages.product.instructionsPlaceholder}
        placeholderTextColor={palette.textMuted}
        style={[styles.input, { borderColor: palette.border, color: palette.text }]}
        multiline
      />
    </View>
  );
}

/** Allergènes du produit, ou « aucun allergène renseigné ». */
export function AllergensCard({ allergens }: { allergens: readonly string[] }) {
  const { palette, style: brand } = useTenant();
  return (
    <View
      style={[
        productStyles.group,
        productStyles.groupCard,
        { backgroundColor: cardBackground(palette), borderColor: palette.border },
      ]}
    >
      <Text style={[productStyles.groupTitle, titleStyle(brand), { color: palette.text }]}>
        {messages.product.allergens}
      </Text>
      <Text style={{ color: palette.textMuted }}>
        {allergens.length > 0 ? allergens.join(', ') : messages.product.noAllergens}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  input: {
    borderWidth: 1,
    borderRadius: 10,
    padding: 12,
    minHeight: 64,
    fontSize: 16,
    textAlignVertical: 'top',
  },
});
