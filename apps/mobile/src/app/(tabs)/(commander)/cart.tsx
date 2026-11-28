import { messages } from '@splash360/i18n';
import { router } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAvailability, useMenu } from '@/api/hooks';
import { useCart } from '@/cart/CartProvider';
import {
  BackButton,
  ErrorState,
  Loading,
  PrimaryButton,
  Screen,
  cardBackground,
  displayText,
  onInk,
  pageBackground,
  radius,
  softShadow,
} from '@/components/ui';
import { formatPrice } from '@/lib/format';
import { displayCart } from '@/menu/display';
import { titleStyle } from '@/components/brand';
import { TAB_BAR_CLEARANCE } from '@/components/layout';
import { useTenant } from '@/tenant/TenantProvider';

/** Panier (lot 2 : contenu et quantités ; récapitulatif, frais et minimum au lot 3). */
export default function CartScreen() {
  const { cart, dispatch } = useCart();
  const { palette, style: brand } = useTenant();
  const insets = useSafeAreaInsets();
  const restaurantId = cart.restaurantId ?? '';
  const menu = useMenu(restaurantId);
  const availability = useAvailability(cart.restaurantId);

  if (!cart.restaurantId || cart.lines.length === 0) {
    return <ErrorState message={messages.cart.empty} onRetry={() => router.replace('/')} />;
  }
  if (menu.isPending) return <Loading />;
  if (menu.isError)
    return <ErrorState message={messages.menu.menuError} onRetry={() => void menu.refetch()} />;

  const { lines, subtotalCents } = displayCart(menu.data, cart.lines);
  const minimum =
    cart.setup.mode === 'delivery' ? (availability.data?.delivery?.minimumCents ?? 0) : 0;
  const missing = Math.max(0, minimum - subtotalCents);
  // Cadeau fidélité retenu (lot 11) : rappel, et avertissement s'il n'y a rien de payant à côté.
  const giftName = cart.reward
    ? (lines.find((l) => l.product?.id === cart.reward?.productId)?.product?.name ?? null)
    : null;
  // Le cadeau compte pour une unité (calcul serveur) : « Offert » si c'est la seule.
  const giftPrice = (productId: string, quantity: number, totalCents: number) =>
    cart.reward?.productId === productId && quantity === 1
      ? messages.gift.offered
      : formatPrice(totalCents);
  const onlyGift =
    cart.reward !== null && cart.lines.every((l) => l.productId === cart.reward?.productId);

  return (
    <Screen>
      <ScrollView
        style={{ backgroundColor: pageBackground(palette) }}
        contentContainerStyle={[styles.content, { paddingTop: insets.top + 8 }]}
      >
        <BackButton />
        <Text
          style={[styles.title, displayText(brand), { color: palette.text }]}
          accessibilityRole="header"
        >
          {messages.cart.title}
        </Text>
        {lines.map(({ line, product, optionNames, totalCents }) => (
          <View
            key={line.key}
            style={[
              styles.line,
              { backgroundColor: cardBackground(palette), borderColor: palette.border },
              softShadow(palette),
            ]}
          >
            <View style={styles.lineText}>
              <Text
                style={[
                  styles.name,
                  titleStyle(brand),
                  { color: product ? palette.text : palette.textMuted },
                ]}
              >
                {product ? product.name : messages.cart.unknownItem}
              </Text>
              {optionNames.length > 0 ? (
                <Text style={{ color: palette.textMuted }}>{optionNames.join(', ')}</Text>
              ) : null}
              {line.note ? (
                <Text style={{ color: palette.textMuted, fontStyle: 'italic' }}>{line.note}</Text>
              ) : null}
              {product?.promo ? (
                <View style={[styles.promo, { backgroundColor: palette.text }]}>
                  <Text style={[styles.promoText, { color: onInk(palette) }]}>
                    {messages.promo.badgeLabel(product.promo)}
                  </Text>
                </View>
              ) : null}
              <View style={styles.qtyRow}>
                <Qty
                  label="−"
                  onPress={() =>
                    dispatch({ type: 'setQuantity', key: line.key, quantity: line.quantity - 1 })
                  }
                />
                <Text style={[styles.qty, { color: palette.text }]}>{line.quantity}</Text>
                <Qty
                  label="+"
                  onPress={() =>
                    dispatch({ type: 'setQuantity', key: line.key, quantity: line.quantity + 1 })
                  }
                />
                <Pressable
                  accessibilityRole="button"
                  onPress={() => dispatch({ type: 'remove', key: line.key })}
                  style={styles.remove}
                >
                  <Text style={{ color: palette.accent }}>{messages.cart.remove}</Text>
                </Pressable>
              </View>
            </View>
            <View style={styles.priceCol}>
              <Text style={[styles.price, { color: palette.text }]}>
                {product ? giftPrice(line.productId, line.quantity, totalCents) : ''}
              </Text>
              {product && cart.reward?.productId === line.productId ? (
                <Text style={{ color: palette.loyalty, fontWeight: '800', fontSize: 13 }}>
                  {messages.gift.offeredOne(line.quantity)}
                </Text>
              ) : null}
            </View>
          </View>
        ))}
        {giftName ? (
          <View
            style={[styles.gift, { backgroundColor: palette.loyalty }]}
            accessibilityRole="alert"
          >
            <Text style={{ color: palette.onLoyalty, fontWeight: '800' }}>
              {messages.loyalty.giftInCart(giftName)}
            </Text>
            {onlyGift ? (
              <Text style={{ color: palette.onLoyalty, fontSize: 13 }}>
                {messages.checkout.issue.reward_needs_paid_items}
              </Text>
            ) : null}
          </View>
        ) : null}
        <Pressable
          accessibilityRole="button"
          onPress={() => router.push({ pathname: '/r/[restaurantId]', params: { restaurantId } })}
          style={styles.more}
        >
          <Text style={{ color: palette.accent, fontWeight: '600', fontSize: 16 }}>
            + {messages.cart.addMore}
          </Text>
        </Pressable>
        <View
          style={[
            styles.subtotal,
            { backgroundColor: cardBackground(palette), borderColor: palette.border },
          ]}
        >
          <Text style={[styles.subtotalLabel, titleStyle(brand), { color: palette.text }]}>
            {messages.cart.subtotal}
          </Text>
          <Text style={[styles.subtotalLabel, titleStyle(brand), { color: palette.text }]}>
            {formatPrice(subtotalCents)}
          </Text>
        </View>
        {lines.some((l) => l.product?.promo) ? (
          <Text style={{ color: palette.textMuted }}>{messages.promo.inCart}</Text>
        ) : null}
        {missing > 0 ? (
          <Text style={[styles.minimum, { color: palette.accent }]} accessibilityRole="alert">
            {messages.checkout.belowMinimum(formatPrice(missing))}
          </Text>
        ) : null}
      </ScrollView>
      <View
        style={[styles.footer, { borderColor: palette.border, paddingBottom: TAB_BAR_CLEARANCE }]}
      >
        <PrimaryButton
          label={messages.cart.checkout}
          disabled={missing > 0 || lines.some((l) => l.product === null)}
          onPress={() => router.push('/checkout')}
        />
      </View>
    </Screen>
  );
}

function Qty({ label, onPress }: { label: string; onPress: () => void }) {
  const { palette } = useTenant();
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={[styles.qtyButton, { borderColor: palette.border }]}
    >
      <Text style={{ color: palette.text, fontSize: 18 }}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  gift: { padding: 12, borderRadius: 12, gap: 2, marginTop: 8 },
  content: { padding: 16, gap: 10, maxWidth: 560, width: '100%', alignSelf: 'center' },
  title: { fontSize: 34, lineHeight: 42, marginBottom: 6 },
  line: {
    flexDirection: 'row',
    gap: 12,
    padding: 14,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
  },
  lineText: { flex: 1, gap: 4 },
  promo: {
    alignSelf: 'flex-start',
    borderRadius: radius.pill,
    paddingHorizontal: 10,
    paddingVertical: 3,
  },
  promoText: { fontSize: 12, fontWeight: '800' },
  name: { fontSize: 16, lineHeight: 21 },
  priceCol: { alignItems: 'flex-end', gap: 2 },
  price: { fontSize: 16, fontWeight: '600' },
  qtyRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 6 },
  qtyButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  qty: { minWidth: 20, textAlign: 'center', fontWeight: '700', fontSize: 16 },
  remove: { marginLeft: 'auto', minHeight: 44, justifyContent: 'center' },
  more: { minHeight: 48, justifyContent: 'center' },
  subtotal: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 16,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
  },
  subtotalLabel: { fontSize: 18, lineHeight: 24 },
  minimum: { marginTop: 12, fontSize: 15, fontWeight: '600' },
  footer: { paddingHorizontal: 16, paddingTop: 12, borderTopWidth: StyleSheet.hairlineWidth },
});
