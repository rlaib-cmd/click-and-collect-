import type { Quote } from '@splash360/contracts';
import { messages } from '@splash360/i18n';
import { StyleSheet, Text, View } from 'react-native';
import { giftUnitsByLine } from '@/cart/gifts';
import { LinePrice } from '@/components/LinePrice';
import { formatPrice } from '@/lib/format';
import { useTenant } from '@/tenant/TenantProvider';
import { checkoutStyles } from './styles';

/**
 * Lignes du devis : quantité, nom, options, promotions de catalogue, et prix (« Offert » ou
 * « dont 1 offert » selon les cadeaux appliqués par le serveur, dans l'ordre, lot 28).
 */
export function OrderLines({ quote }: { quote: Quote }) {
  const { palette } = useTenant();
  const giftUnits = giftUnitsByLine(quote.loyalty?.rewards ?? [], quote.lines);
  return (
    <View style={checkoutStyles.section}>
      {quote.lines.map((l, i) => (
        <View key={`${l.productId}-${i}`} style={styles.line}>
          <Text style={[styles.lineName, { color: palette.text }]}>
            {l.quantity} × {l.name}
            {l.options.length > 0 ? (
              <Text
                style={{ color: palette.textMuted }}
              >{`\n${l.options.map((o) => o.name).join(', ')}`}</Text>
            ) : null}
            {l.discounts.map((d, j) => (
              <Text
                key={j}
                style={{ color: palette.loyalty, fontWeight: '700' }}
              >{`\n${messages.promo.catalogLine(d.name, d.units)} · − ${formatPrice(d.cents)}`}</Text>
            ))}
          </Text>
          <LinePrice
            quantity={l.quantity}
            totalCents={l.totalCents}
            giftUnits={giftUnits[i] ?? 0}
          />
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  line: { flexDirection: 'row', justifyContent: 'space-between', gap: 12 },
  lineName: { flex: 1, fontSize: 16 },
});
