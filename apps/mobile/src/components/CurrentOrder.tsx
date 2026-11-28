import { messages } from '@splash360/i18n';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useOrderTracking } from '@/api/hooks';
import { parseStoredCart, reorderCart } from '@/cart/cart';
import { useCart } from '@/cart/CartProvider';
import { listSavedOrders, type SavedOrder } from '@/orders/storage';
import { useTenant } from '@/tenant/TenantProvider';
import { titleStyle } from './brand';
import { Icon } from './icons';
import { cardBackground, displayText, radius, softShadow } from './ui/tokens';

/** Une commande reste « en cours » sur l'appareil pendant 24 heures au plus. */
export const ACTIVE_FOR_MS = 24 * 60 * 60 * 1000;
export const FINISHED = ['completed', 'cancelled', 'refunded', 'payment_failed'];

/** Commandes de cet appareil, relues à chaque retour sur l'écran. */
export function useSavedOrders(): SavedOrder[] {
  const { config } = useTenant();
  const [orders, setOrders] = useState<SavedOrder[]>([]);
  useFocusEffect(
    useCallback(() => {
      void listSavedOrders(config.tenant.subdomain).then(setOrders);
    }, [config.tenant.subdomain]),
  );
  return orders;
}

/**
 * Accueil : bandeau de la commande du jour (statut, QR code de retrait) et
 * « Commander comme la dernière fois ».
 */
export function OrderShortcuts() {
  const orders = useSavedOrders();
  const latest = orders[0];
  const recent =
    latest && Date.now() - Date.parse(latest.createdAt) < ACTIVE_FOR_MS ? latest : undefined;
  const last = orders.find((o) => o.cart);
  return (
    <View style={styles.wrap}>
      {recent ? <CurrentOrderBanner order={recent} /> : null}
      {last ? <ReorderButton order={last} /> : null}
    </View>
  );
}

function CurrentOrderBanner({ order }: { order: SavedOrder }) {
  const { palette, radii, style } = useTenant();
  const tracking = useOrderTracking(order.orderId, order.accessToken, { bannerOnly: true });
  const data = tracking.data;
  if (!data || FINISHED.includes(data.status)) return null;
  const toPay = data.status === 'pending_payment';
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() =>
        router.push({ pathname: '/order/[orderId]', params: { orderId: order.orderId } })
      }
      style={[styles.banner, { backgroundColor: palette.text, borderRadius: radii.card + 6 }]}
    >
      <View style={styles.bannerText}>
        <Text style={[styles.bannerTitle, titleStyle(style), { color: palette.background }]}>
          {messages.current.title(data.number)}
        </Text>
        <Text style={{ color: palette.background, opacity: 0.85 }}>
          {messages.order.status[data.status]}
        </Text>
        <Text style={{ color: palette.background, fontWeight: '800' }}>
          {toPay ? messages.current.follow : messages.current.showQr} →
        </Text>
      </View>
      <View style={[styles.qr, { backgroundColor: palette.primary, borderRadius: radii.card }]}>
        <Icon name="qr" color={palette.onPrimary} size={30} />
      </View>
    </Pressable>
  );
}

function ReorderButton({ order }: { order: SavedOrder }) {
  const { palette, style } = useTenant();
  const { dispatch } = useCart();
  const reorder = () => {
    const cart = reorderCart(parseStoredCart(order.cart ?? null));
    if (!cart) return;
    dispatch({ type: 'restore', state: cart });
    router.push('/cart');
  };
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${messages.home.lastOrder}, ${messages.home.reorder}${
        order.summary ? ` : ${order.summary}` : ''
      }`}
      onPress={reorder}
      style={({ pressed }) => [
        styles.reorder,
        {
          backgroundColor: cardBackground(palette),
          borderColor: palette.border,
          opacity: pressed ? 0.7 : 1,
        },
        softShadow(palette),
      ]}
    >
      <Icon name="receipt" color={palette.text} size={24} />
      <View style={styles.bannerText}>
        <Text style={[styles.reorderTitle, displayText(style), { color: palette.text }]}>
          {messages.home.lastOrder}
        </Text>
        {order.summary ? (
          <Text style={{ color: palette.textMuted, fontSize: 13 }} numberOfLines={1}>
            {order.summary}
          </Text>
        ) : null}
      </View>
      <Text style={[styles.reorderAction, { color: palette.text }]}>{messages.home.reorder}</Text>
      <Icon name="chevron" color={palette.text} size={16} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 12 },
  banner: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16 },
  bannerText: { flex: 1, gap: 4 },
  bannerTitle: { fontSize: 20, fontWeight: '900' },
  qr: { width: 56, height: 56, alignItems: 'center', justifyContent: 'center' },
  reorder: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.md,
    minHeight: 60,
  },
  reorderTitle: { fontSize: 18, lineHeight: 24 },
  reorderAction: { fontSize: 14, fontWeight: '700' },
});
