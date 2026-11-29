import type { RestaurantDto } from '@splash360/contracts';
import { messages } from '@splash360/i18n';
import { Pressable, StyleSheet, Text } from 'react-native';
import { useCart } from '@/cart/CartProvider';
import { Icon } from '@/components/icons';
import { space } from '@/components/ui';
import { useTenant } from '@/tenant/TenantProvider';
import { goOrder } from './goOrder';

const h = messages.home;

/** Ligne de retrait : mode du panier et ville du restaurant, « Changer › » vers le choix. */
export function PickupRow({ restaurant }: { restaurant: RestaurantDto }) {
  const { palette } = useTenant();
  const { cart } = useCart();
  const mode = cart.setup.mode === 'delivery' ? messages.loyalty.delivery : messages.loyalty.pickup;
  const place = restaurant.city || restaurant.addressLine;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={h.changeLabel(mode, place)}
      onPress={goOrder}
      style={[styles.pickup, { backgroundColor: palette.background, borderColor: palette.border }]}
    >
      <Icon name="bag" color={palette.text} size={20} />
      <Text style={[styles.pickupText, { color: palette.text }]} numberOfLines={1}>
        <Text style={styles.pickupMode}>{mode}</Text>
        <Text style={{ color: palette.textMuted }}>{` · ${place}`}</Text>
      </Text>
      <Text style={[styles.pickupChange, { color: palette.text }]}>{h.change}</Text>
      <Icon name="chevron" color={palette.text} size={16} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pickup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingHorizontal: space.lg,
    minHeight: 48,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  pickupText: { flex: 1, fontSize: 14 },
  pickupMode: { fontWeight: '800' },
  pickupChange: { fontSize: 14, fontWeight: '800' },
});
