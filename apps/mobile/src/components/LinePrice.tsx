import { messages } from '@splash360/i18n';
import { StyleSheet, Text, View, type TextStyle } from 'react-native';
import { linePriceLabel } from '@/cart/gifts';
import { useTenant } from '@/tenant/TenantProvider';

/**
 * Prix d'une ligne (panier, récapitulatif, suivi de commande) : « Offert » quand tous ses
 * articles sont des cadeaux fidélité, sinon le prix, et dessous « dont 1 offert » (lot 28).
 * `blank` : ligne dont le produit n'est plus à la carte, sans prix.
 */
export function LinePrice({
  quantity,
  totalCents,
  giftUnits,
  priceStyle,
  blank = false,
}: {
  quantity: number;
  totalCents: number;
  giftUnits: number;
  priceStyle?: TextStyle;
  blank?: boolean;
}) {
  const { palette } = useTenant();
  return (
    <View style={styles.price}>
      <Text style={[priceStyle, { color: palette.text }]}>
        {blank ? '' : linePriceLabel(giftUnits, quantity, totalCents)}
      </Text>
      {!blank && giftUnits > 0 ? (
        <Text style={{ color: palette.loyalty, fontWeight: '800', fontSize: 13 }}>
          {messages.gift.offeredUnits(giftUnits, quantity)}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  price: { alignItems: 'flex-end', gap: 2 },
});
