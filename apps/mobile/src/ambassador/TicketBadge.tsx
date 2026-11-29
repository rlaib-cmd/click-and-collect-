import { messages } from '@splash360/i18n';
import { StyleSheet, Text, View } from 'react-native';
import { useTenant } from '@/tenant/TenantProvider';

/** « ✓ Ticket … enregistré » : la participation est enregistrée. */
export function TicketBadge({ ticketRef }: { ticketRef: string }) {
  const { palette } = useTenant();
  return (
    <View style={[styles.badge, { borderColor: palette.primary }]}>
      <Text style={{ color: palette.text, fontWeight: '800' }}>
        ✓ {messages.ambassador.ticketRegistered(ticketRef)}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: { borderWidth: 2, borderRadius: 12, paddingVertical: 10, paddingHorizontal: 14 },
});
