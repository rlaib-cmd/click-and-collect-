import type { ProductDto } from '@splash360/contracts';
import { messages } from '@splash360/i18n';
import { Image } from 'expo-image';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { CheckerBand } from '@/components/brand';
import { photoProps } from '@/components/photo';
import { displayText, onInk, radius, space } from '@/components/ui';
import { formatPrice } from '@/lib/format';
import { useScaled } from '@/lib/useScaled';
import { heroVisualSize } from '@/menu/hero';
import { useTenant } from '@/tenant/TenantProvider';
import { goOrder } from './goOrder';

const h = messages.home;

/**
 * Visuel de campagne de l'enseigne (ADR 0035) : pleine largeur, à ses propres proportions, sans
 * texte ajouté (l'affiche a le sien), toujours entier ; sur un écran bas, réduit et centré sur la
 * couleur de l'enseigne pour laisser « Commander » visible. Le toucher ouvre la commande.
 */
export function HeroVisual({ url }: { url: string }) {
  const { config, palette } = useTenant();
  const screen = useWindowDimensions();
  const [image, setImage] = useState<{ width: number; height: number } | null>(null);
  const size = heroVisualSize({
    screenWidth: screen.width,
    screenHeight: screen.height,
    image,
  });
  return (
    <View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={h.heroVisual(config.tenant.name)}
        onPress={goOrder}
        style={({ pressed }) => [
          styles.heroVisual,
          { backgroundColor: palette.primary, opacity: pressed ? 0.9 : 1 },
        ]}
      >
        <View style={[styles.heroFrame, size.frame]}>
          <Image
            {...photoProps}
            source={{ uri: url }}
            style={size.image}
            contentFit="contain"
            contentPosition="center"
            onLoad={(e) => setImage({ width: e.source.width, height: e.source.height })}
            accessibilityIgnoresInvertColors
          />
        </View>
      </Pressable>
      <CheckerBand />
    </View>
  );
}

/**
 * Bloc à la une, pleine largeur, sur la couleur de l'enseigne : nom du produit en très grand, son
 * prix et sa photo posée directement sur la couleur ; sans photo, le nom de l'enseigne.
 */
export function Hero({ product }: { product: ProductDto | null }) {
  const { config, palette, style } = useTenant();
  const scaled = useScaled();
  const title = product?.name ?? config.tenant.name;
  const long = title.length > 16;
  return (
    <View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={product ? h.hero(product.name) : h.order}
        onPress={goOrder}
        style={[styles.hero, { backgroundColor: palette.primary }]}
      >
        <Text
          style={[
            styles.heroTitle,
            displayText(style),
            long ? styles.heroTitleLong : null,
            { color: palette.onPrimary },
          ]}
          numberOfLines={2}
        >
          {title}
        </Text>
        {product ? (
          <View style={[styles.heroPrice, { backgroundColor: palette.text }]}>
            <Text style={[styles.heroPriceText, displayText(style), { color: onInk(palette) }]}>
              {formatPrice(product.priceCents)}
            </Text>
          </View>
        ) : null}
        {!product && config.theme.tagline ? (
          <Text style={[styles.tagline, { color: palette.onPrimary }]}>{config.theme.tagline}</Text>
        ) : null}
        {product?.imageUrl ? (
          <Image
            {...photoProps}
            source={{ uri: product.imageUrl }}
            style={[styles.heroPhoto, { height: scaled(210) }]}
            contentFit="contain"
            accessibilityIgnoresInvertColors
          />
        ) : null}
      </Pressable>
      <CheckerBand />
    </View>
  );
}

const styles = StyleSheet.create({
  hero: {
    alignItems: 'center',
    paddingHorizontal: space.lg,
    paddingTop: space.lg,
    paddingBottom: space.md,
    gap: space.sm,
  },
  heroTitle: { fontSize: 56, lineHeight: 62, textAlign: 'center' },
  heroTitleLong: { fontSize: 42, lineHeight: 48 },
  heroPrice: {
    borderRadius: radius.pill,
    paddingHorizontal: space.lg,
    paddingVertical: 2,
  },
  heroPriceText: { fontSize: 24, lineHeight: 32 },
  tagline: { fontSize: 17, fontWeight: '600', textAlign: 'center' },
  heroPhoto: { width: '100%', height: 210 },
  heroVisual: { alignItems: 'center', overflow: 'hidden' },
  heroFrame: { alignItems: 'center', justifyContent: 'center' },
});
