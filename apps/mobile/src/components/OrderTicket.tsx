import type { OrderTracking } from '@splash360/contracts';
import { messages } from '@splash360/i18n';
import { StyleSheet, Text, View } from 'react-native';
import { useTenant } from '@/tenant/TenantProvider';
import { statusLabel } from '@/lib/tracking';
import { Icon } from './icons';
import { OrderProgress } from './OrderTimeline';
import { TenantLogo } from './TenantLogo';
import { Ticket } from './ui/kit';
import { displayText, strongText } from './ui/tokens';

const t = messages.orders;

/** Statuts sans coche : la commande n'est pas (ou plus) en cours de préparation. */
const UNCHECKED = ['pending_payment', 'payment_failed', 'cancelled', 'refunded'];

/** Taille du numéro selon sa longueur : il tient toujours sur une ligne à 390 points de large. */
export function numberFontSize(label: string): number {
  if (label.length <= 5) return 100;
  if (label.length === 6) return 84;
  return 70;
}

/**
 * Ticket de commande : logo, statut, grand numéro, talon aux couleurs de l'enseigne
 * (« Comptoir retrait » et le restaurant, ou « Livraison »).
 */
export function OrderTicket({
  order,
  restaurantName,
}: {
  order: Pick<OrderTracking, 'number' | 'status' | 'mode' | 'history'>;
  restaurantName?: string | undefined;
}) {
  const { palette, style } = useTenant();
  const label = t.number(order.number);
  const checked = !UNCHECKED.includes(order.status);
  return (
    <Ticket
      compact
      stubColor={palette.primary}
      stub={
        <>
          <Text style={[styles.stubTitle, strongText(style), { color: palette.onPrimary }]}>
            {order.mode === 'delivery' ? t.delivery : t.counter}
          </Text>
          {restaurantName ? (
            <Text style={[styles.stubText, { color: palette.onPrimary }]} numberOfLines={1}>
              {restaurantName}
            </Text>
          ) : null}
        </>
      }
    >
      <TenantLogo size={28} wide />
      <View style={styles.status} accessibilityLiveRegion="polite">
        {checked ? (
          <View style={[styles.check, { backgroundColor: palette.primary }]}>
            <Icon name="check" color={palette.onPrimary} size={18} />
          </View>
        ) : null}
        <Text style={[styles.statusText, strongText(style), { color: palette.text }]}>
          {statusLabel(order)}
        </Text>
      </View>
      <Text
        style={[
          styles.number,
          displayText(style),
          { color: palette.text, fontSize: numberFontSize(label) },
        ]}
        accessibilityLabel={t.numberLabel(order.number)}
        numberOfLines={1}
      >
        {label}
      </Text>
      <OrderProgress order={order} />
    </Ticket>
  );
}

const styles = StyleSheet.create({
  status: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 4 },
  check: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  statusText: { fontSize: 22, lineHeight: 28, flexShrink: 1, textAlign: 'center' },
  number: { textAlign: 'center', includeFontPadding: false },
  stubTitle: { fontSize: 24, lineHeight: 30, textAlign: 'center' },
  stubText: { fontSize: 17, fontWeight: '600', textAlign: 'center' },
});
