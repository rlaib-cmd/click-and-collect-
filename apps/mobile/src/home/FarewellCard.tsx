import { messages } from '@splash360/i18n';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Card } from '@/components/ui';
import { farewellMessage, type DeletionOutcome } from '@/loyalty/account-deletion';
import { useTenant } from '@/tenant/TenantProvider';

/** Compte tout juste supprimé (ADR 0028) : confirmation jusqu'à sa fermeture. */
export function FarewellCard({
  farewell,
  onDismiss,
}: {
  farewell: DeletionOutcome;
  onDismiss: () => void;
}) {
  const { palette } = useTenant();
  return (
    <Card style={styles.farewell}>
      <View accessibilityRole="alert" style={styles.farewellInner}>
        <Text style={{ color: palette.text, flex: 1, lineHeight: 20 }}>
          {farewellMessage(farewell)}
        </Text>
        <Pressable accessibilityRole="button" onPress={onDismiss} hitSlop={8} style={styles.link}>
          <Text style={{ color: palette.accent, fontWeight: '700' }}>
            {messages.accountDeletion.dismiss}
          </Text>
        </Pressable>
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  farewell: { padding: 14 },
  farewellInner: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  link: { minHeight: 44, justifyContent: 'center' },
});
