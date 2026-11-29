import type { Quote } from '@splash360/contracts';
import { messages } from '@splash360/i18n';
import { StyleSheet, Text, View } from 'react-native';
import type { OrderMode } from '@/cart/cart';
import { formatPrice } from '@/lib/format';
import { useTenant } from '@/tenant/TenantProvider';
import { checkoutStyles } from './styles';

/**
 * Montants recalculés par le serveur : sous-total, frais, remises (fidélité, promotions de
 * catalogue, code promo) et total.
 */
export function Totals({ quote, mode }: { quote: Quote; mode: OrderMode }) {
  const { palette } = useTenant();
  const totals = quote.totals;
  return (
    <View style={[checkoutStyles.section, styles.totals, { borderColor: palette.border }]}>
      <Row label={messages.cart.subtotal} value={formatPrice(totals.subtotalCents)} />
      {mode === 'delivery' ? (
        <Row
          label={messages.checkout.deliveryFee}
          value={
            totals.deliveryFeeCents === 0
              ? messages.checkout.free
              : formatPrice(totals.deliveryFeeCents)
          }
        />
      ) : null}
      {totals.serviceFeeCents > 0 ? (
        <Row label={messages.checkout.serviceFee} value={formatPrice(totals.serviceFeeCents)} />
      ) : null}
      {totals.discountCents > 0 ? (
        <Row label={messages.loyalty.discount} value={`− ${formatPrice(totals.discountCents)}`} />
      ) : null}
      {quote.adjustments.map((a, i) => (
        <Row
          key={`promo-${i}`}
          label={
            a.kind === 'fee'
              ? messages.promo.catalogFee(a.name)
              : messages.promo.catalogDiscount(a.name)
          }
          value={a.kind === 'fee' ? formatPrice(a.cents) : `− ${formatPrice(a.cents)}`}
        />
      ))}
      {totals.promoDiscountCents > 0 && quote.promoCode ? (
        <Row
          label={messages.promo.line(quote.promoCode)}
          value={`− ${formatPrice(totals.promoDiscountCents)}`}
        />
      ) : null}
      <Row label={messages.checkout.total} value={formatPrice(totals.totalCents)} strong />
    </View>
  );
}

function Row({ label, value, strong = false }: { label: string; value: string; strong?: boolean }) {
  const { palette } = useTenant();
  const style = [styles.rowText, { color: palette.text }, strong ? styles.strong : null];
  return (
    <View style={styles.row}>
      <Text style={style}>{label}</Text>
      <Text style={style}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  totals: { borderTopWidth: 1, paddingTop: 12 },
  row: { flexDirection: 'row', justifyContent: 'space-between' },
  rowText: { fontSize: 16 },
  strong: { fontSize: 18, fontWeight: '700' },
});
