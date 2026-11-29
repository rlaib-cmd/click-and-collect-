import { messages } from '@splash360/i18n';
import { router } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';
import { titleStyle } from '@/components/brand';
import { PrimaryButton, Screen } from '@/components/ui';
import { useTenant } from '@/tenant/TenantProvider';
import { issueText } from './refusals';
import { checkoutStyles } from './styles';

/** Panier refusé au devis (produit indisponible, minimum…) : les problèmes, puis retour au panier. */
export function Issues({ codes }: { codes: readonly string[] }) {
  const { palette, style: brand } = useTenant();
  const texts = [...new Set(codes.map(issueText))];
  return (
    <Screen>
      <View style={styles.issues}>
        <Text
          style={[checkoutStyles.title, titleStyle(brand), { color: palette.text }]}
          accessibilityRole="header"
        >
          {messages.checkout.issuesTitle}
        </Text>
        {texts.map((t) => (
          <Text key={t} style={{ color: palette.text, fontSize: 16 }} accessibilityRole="alert">
            • {t}
          </Text>
        ))}
        <PrimaryButton label={messages.checkout.backToCart} onPress={() => router.back()} />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  issues: { flex: 1, padding: 24, gap: 12, justifyContent: 'center' },
});
