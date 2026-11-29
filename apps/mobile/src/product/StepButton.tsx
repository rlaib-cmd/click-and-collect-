import { messages } from '@splash360/i18n';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useTenant } from '@/tenant/TenantProvider';
import { productStyles } from './styles';

/** Bouton rond « − » ou « + » (quantité du produit, ou d'une option prise plusieurs fois). */
export function StepButton({
  label,
  a11y,
  onPress,
}: {
  label: string;
  a11y: string;
  onPress: () => void;
}) {
  const { palette } = useTenant();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={a11y}
      onPress={onPress}
      style={[styles.step, { borderColor: palette.border }]}
    >
      <Text style={[styles.stepText, { color: palette.text }]}>{label}</Text>
    </Pressable>
  );
}

/** Quantité du produit : « − », nombre, « + » (de 1 à 99). */
export function QuantityStepper({
  quantity,
  onChange,
}: {
  quantity: number;
  onChange: (update: (q: number) => number) => void;
}) {
  const { palette } = useTenant();
  return (
    <View style={styles.stepper} accessibilityLabel={messages.product.quantity(quantity)}>
      <StepButton
        label="−"
        a11y={messages.product.decrease}
        onPress={() => onChange((q) => Math.max(1, q - 1))}
      />
      <Text style={[productStyles.qty, { color: palette.text }]}>{quantity}</Text>
      <StepButton
        label="+"
        a11y={messages.product.increase}
        onPress={() => onChange((q) => Math.min(99, q + 1))}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  stepper: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  step: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepText: { fontSize: 22, fontWeight: '600' },
});
