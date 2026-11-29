import { messages } from '@splash360/i18n';
import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useMenu } from '@/api/hooks';
import { useCart } from '@/cart/CartProvider';
import { ErrorState, Loading, PrimaryButton, Screen, pageBackground } from '@/components/ui';
import { formatPrice } from '@/lib/format';
import { findProduct } from '@/menu/display';
import {
  activeGroups,
  displayUnitPrice,
  emptySelection,
  missingGroups,
  optionCount,
  selectedOptionIds,
  stepOption,
  toggleOption,
  type Selection,
} from '@/menu/selection';
import { titleStyle } from '@/components/brand';
import { TAB_BAR_CLEARANCE } from '@/components/layout';
import { OptionGroupCard } from '@/product/OptionGroupCard';
import { AllergensCard, NoteCard } from '@/product/ProductExtras';
import { ProductPhoto } from '@/product/ProductPhoto';
import { QuantityStepper } from '@/product/StepButton';
import { useTenant } from '@/tenant/TenantProvider';

export default function ProductScreen() {
  const { restaurantId, productId, reward } = useLocalSearchParams<{
    restaurantId: string;
    productId: string;
    /** Mode cadeau (lot 11) : palier dont ce produit est offert. */
    reward?: string;
  }>();
  const { palette, style: brand } = useTenant();
  const { dispatch } = useCart();
  const insets = useSafeAreaInsets();
  const menu = useMenu(restaurantId);
  const product = useMemo(
    () => (menu.data ? findProduct(menu.data, productId) : null),
    [menu.data, productId],
  );
  const [selection, setSelection] = useState<Selection | null>(null);
  const [quantity, setQuantity] = useState(1);
  const [note, setNote] = useState('');

  if (menu.isPending) return <Loading />;
  if (menu.isError)
    return <ErrorState message={messages.menu.menuError} onRetry={() => void menu.refetch()} />;
  if (!product || !product.available)
    return <ErrorState message={messages.product.notFound} onRetry={() => router.back()} />;

  const current = selection ?? emptySelection(product);
  const missing = missingGroups(product, current);
  const total = displayUnitPrice(product, current) * quantity;

  const add = () => {
    dispatch({
      type: 'add',
      restaurantId,
      productId: product.id,
      quantity,
      optionIds: selectedOptionIds(product, current),
      note: note.trim() || null,
    });
    if (reward) {
      dispatch({ type: 'addReward', reward: { rewardId: reward, productId: product.id } });
      router.navigate('/cart');
      return;
    }
    router.back();
  };

  return (
    <Screen>
      <ScrollView
        style={{ backgroundColor: pageBackground(palette) }}
        contentContainerStyle={[styles.content, { paddingTop: insets.top + 8 }]}
      >
        <Pressable
          accessibilityRole="button"
          onPress={() => router.back()}
          style={styles.close}
          hitSlop={8}
        >
          <Text style={[styles.closeText, { color: palette.accent }]}>
            {messages.product.close}
          </Text>
        </Pressable>
        {product.imageUrl ? <ProductPhoto url={product.imageUrl} /> : null}
        <Text
          style={[styles.title, titleStyle(brand), { color: palette.text }]}
          accessibilityRole="header"
        >
          {product.name}
        </Text>
        {product.description ? (
          <Text style={{ color: palette.textMuted, fontSize: 16 }}>{product.description}</Text>
        ) : null}
        <Text style={[styles.base, { color: palette.text }]}>
          {formatPrice(product.priceCents)}
        </Text>
        {reward ? (
          <Text
            style={[
              styles.giftBanner,
              { backgroundColor: palette.loyalty, color: palette.onLoyalty },
            ]}
            accessibilityRole="alert"
          >
            {messages.loyalty.giftBanner}
          </Text>
        ) : null}

        {activeGroups(product, current).map((group) => (
          <OptionGroupCard
            key={group.id}
            group={group}
            chosen={current[group.id] ?? []}
            countOf={(optionId) => optionCount(current, group, optionId)}
            onToggle={(optionId) => setSelection(toggleOption(current, group, optionId, product))}
            onStep={(optionId, delta) =>
              setSelection(stepOption(current, group, optionId, delta, product))
            }
          />
        ))}

        <NoteCard note={note} onChange={setNote} />
        <AllergensCard allergens={product.allergens} />
      </ScrollView>

      <View
        style={[styles.footer, { borderColor: palette.border, paddingBottom: TAB_BAR_CLEARANCE }]}
      >
        <QuantityStepper quantity={quantity} onChange={setQuantity} />
        <PrimaryButton
          style={styles.addButton}
          disabled={missing.length > 0}
          label={
            missing[0]
              ? messages.product.missing(missing[0].name)
              : reward
                ? messages.loyalty.addGift
                : messages.product.add(formatPrice(total))
          }
          onPress={add}
        />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, gap: 8, paddingBottom: 32 },
  close: { alignSelf: 'flex-end', minHeight: 44, justifyContent: 'center' },
  closeText: { fontSize: 16, fontWeight: '600' },
  giftBanner: { padding: 12, borderRadius: 12, fontWeight: '800', overflow: 'hidden' },
  title: { fontSize: 26, lineHeight: 32, marginTop: 8 },
  base: { fontSize: 20, fontWeight: '800' },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingTop: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  addButton: { flex: 1 },
});
