import type { ProductDto } from '@splash360/contracts';
import { messages } from '@splash360/i18n';
import { Image } from 'expo-image';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { titleStyle } from '@/components/brand';
import { formatPrice } from '@/lib/format';
import { useScaled } from '@/lib/useScaled';
import { onInk, radius, softShadow } from '@/components/ui/tokens';
import { useTenant } from '@/tenant/TenantProvider';
import { photoProps } from './photo';

/**
 * Carte produit façon borne : photo en haut sur fond blanc, nom, description courte, prix.
 * `footer` remplace le prix (cadeaux : « Choisir », points manquants). Badge « Promo » : produit
 * concerné par une promotion de catalogue de la caisse (lot 24).
 */
export function ProductCard({
  product,
  onPress,
  width,
  dimmed = false,
  footer,
  overlay,
  accessibilityLabel,
}: {
  product: Pick<ProductDto, 'name' | 'description' | 'priceCents' | 'imageUrl' | 'available'> &
    Partial<Pick<ProductDto, 'promo'>>;
  onPress?: () => void;
  width?: number;
  dimmed?: boolean;
  footer?: ReactNode;
  overlay?: ReactNode;
  accessibilityLabel?: string;
}) {
  // Photo à la taille de l'écran (petit téléphone, grand téléphone, tablette).
  const scaled = useScaled();
  const { palette, style } = useTenant();
  const unavailable = !product.available;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={
        accessibilityLabel ?? `${product.name}, ${formatPrice(product.priceCents)}`
      }
      accessibilityState={{ disabled: unavailable || !onPress }}
      disabled={unavailable || !onPress}
      onPress={onPress}
      style={[
        styles.card,
        width ? { width } : styles.flex,
        {
          backgroundColor: palette.mode === 'dark' ? palette.surface : '#FFFFFF',
          borderRadius: radius.md,
          borderColor: palette.border,
        },
        softShadow(palette),
      ]}
    >
      <View
        style={[styles.photoBox, { height: scaled(150), opacity: dimmed || unavailable ? 0.4 : 1 }]}
      >
        {product.imageUrl ? (
          <Image
            {...photoProps}
            source={{ uri: product.imageUrl }}
            style={styles.photo}
            contentFit="contain"
            accessibilityIgnoresInvertColors
          />
        ) : (
          <Text style={[styles.initial, { color: palette.border }]}>
            {product.name.charAt(0).toUpperCase()}
          </Text>
        )}
        {overlay ? <View style={styles.overlay}>{overlay}</View> : null}
        {product.promo && !unavailable ? (
          <View
            style={[styles.promo, { backgroundColor: palette.text }]}
            accessibilityLabel={messages.promo.badgeLabel(product.promo)}
          >
            <Text style={[styles.promoText, { color: onInk(palette) }]}>
              {messages.promo.badge}
            </Text>
          </View>
        ) : null}
      </View>
      <View style={styles.body}>
        <Text style={[styles.name, titleStyle(style), { color: palette.text }]} numberOfLines={2}>
          {product.name}
        </Text>
        {product.description ? (
          <Text style={[styles.description, { color: palette.textMuted }]} numberOfLines={2}>
            {product.description}
          </Text>
        ) : null}
        <View style={styles.footer}>
          {footer ??
            (unavailable ? (
              <Text style={[styles.unavailable, { color: palette.textMuted }]}>
                {messages.menu.unavailable}
              </Text>
            ) : (
              <View style={[styles.priceChip, { backgroundColor: palette.primary }]}>
                <Text style={[styles.price, { color: palette.onPrimary }]}>
                  {formatPrice(product.priceCents)}
                </Text>
              </View>
            ))}
        </View>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  card: {
    overflow: 'hidden',
    borderWidth: StyleSheet.hairlineWidth,
  },
  photoBox: { height: 150, alignItems: 'center', justifyContent: 'center', padding: 10 },
  photo: { width: '100%', height: '100%' },
  promo: {
    position: 'absolute',
    top: 8,
    left: 8,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radius.pill,
  },
  promoText: { fontSize: 13, fontWeight: '900', textTransform: 'uppercase', letterSpacing: 0.5 },
  initial: { fontSize: 48, fontWeight: '900' },
  overlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  body: { paddingHorizontal: 12, paddingBottom: 12, gap: 4, flexGrow: 1 },
  name: { fontSize: 15, lineHeight: 20 },
  description: { fontSize: 12, lineHeight: 16 },
  footer: { marginTop: 'auto', paddingTop: 8, alignItems: 'flex-start' },
  priceChip: { borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 4 },
  price: { fontSize: 15, fontWeight: '800' },
  unavailable: { fontSize: 14, fontWeight: '700' },
});
