import type { ProductDto, RestaurantDto } from '@splash360/contracts';
import { messages } from '@splash360/i18n';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useMenu, useRestaurants } from '@/api/hooks';
import { CheckerBand } from '@/components/brand';
import { OrderShortcuts } from '@/components/CurrentOrder';
import { AmbassadorCard } from '@/components/AmbassadorCard';
import { FeaturedProducts } from '@/components/FeaturedProducts';
import { Icon } from '@/components/icons';
import { FidelityCard, JoinCard } from '@/components/loyalty';
import { TenantLogo } from '@/components/TenantLogo';
import {
  Card,
  PrimaryButton,
  SectionHeader,
  displayText,
  onInk,
  pageBackground,
  radius,
  space,
  strongText,
} from '@/components/ui';
import { useCart } from '@/cart/CartProvider';
import { formatPrice } from '@/lib/format';
import { farewellMessage } from '@/loyalty/account-deletion';
import { useLoyalty } from '@/loyalty/LoyaltyProvider';
import { tierProducts, useRewardCatalog } from '@/loyalty/rewards';
import { categoryTiles, homeRestaurant, type CategoryTile } from '@/menu/featured';
import { heroVisualSize, homeHero } from '@/menu/hero';
import { useScaled } from '@/lib/useScaled';
import { useTenant } from '@/tenant/TenantProvider';
import { photoProps } from '@/components/photo';

const t = messages.loyalty;
const h = messages.home;

const goOrder = () => router.navigate('/commander');

/**
 * Accueil (proposition de design) : en-tête compact au logo centré, bandeau du club, ligne de
 * retrait, visuel de campagne de l'enseigne (ADR 0035) ou produit à la une sur sa couleur,
 * « Commander », la carte par catégories, puis le club.
 */
export default function HomeScreen() {
  const { config, palette, style } = useTenant();
  const { program, member, farewell, dismissFarewell } = useLoyalty();
  const insets = useSafeAreaInsets();
  const club = program?.enabled ? program : null;
  const { cart } = useCart();
  const catalog = useRewardCatalog(cart);
  const restaurants = useRestaurants();
  const restaurant =
    restaurants.data?.find((r) => r.id === cart.restaurantId) ??
    restaurants.data?.find((r) => r.id === homeRestaurant(restaurants.data));
  const menu = useMenu(restaurant?.id ?? '');
  const hero = homeHero(config.theme.heroImageUrl, menu.data);
  const categories = categoryTiles(menu.data);

  return (
    <ScrollView
      style={{ backgroundColor: pageBackground(palette) }}
      contentContainerStyle={styles.page}
    >
      <View
        style={[
          styles.header,
          {
            paddingTop: insets.top + space.sm,
            backgroundColor: palette.background,
            borderColor: palette.border,
          },
        ]}
      >
        {config.theme.logoUrl ? (
          <TenantLogo size={30} wide />
        ) : (
          <View style={styles.headerName}>
            <TenantLogo size={30} />
            <Text
              style={[styles.brandName, strongText(style), { color: palette.text }]}
              accessibilityRole="header"
            >
              {config.tenant.name}
            </Text>
          </View>
        )}
      </View>

      {club ? <ClubStrip welcomePoints={club.welcomePoints} /> : null}
      {restaurant ? <PickupRow restaurant={restaurant} /> : null}

      {hero.kind === 'visual' ? <HeroVisual url={hero.url} /> : <Hero product={hero.product} />}

      <View style={styles.content}>
        <PrimaryButton label={h.order} variant="ink" onPress={goOrder} style={styles.orderButton} />

        {/* Compte tout juste supprimé (ADR 0028) : confirmation jusqu'à sa fermeture. */}
        {farewell ? (
          <Card style={styles.farewell}>
            <View accessibilityRole="alert" style={styles.farewellInner}>
              <Text style={{ color: palette.text, flex: 1, lineHeight: 20 }}>
                {farewellMessage(farewell)}
              </Text>
              <Pressable
                accessibilityRole="button"
                onPress={dismissFarewell}
                hitSlop={8}
                style={styles.link}
              >
                <Text style={{ color: palette.accent, fontWeight: '700' }}>
                  {messages.accountDeletion.dismiss}
                </Text>
              </Pressable>
            </View>
          </Card>
        ) : null}

        <OrderShortcuts />

        {restaurant && categories.length > 0 ? (
          <Categories restaurantId={restaurant.id} categories={categories} />
        ) : null}

        <AmbassadorCard />

        {/* Photos des produits mis en avant par la marque, pour tous les visiteurs. */}
        <FeaturedProducts />

        {club ? (
          <>
            <SectionHeader
              title={t.rewardsTitle}
              action={messages.tabs.rewards}
              onAction={() => router.navigate('/avantages')}
            />
            <View style={styles.grid}>
              {club.rewards.slice(0, 2).map((r) => {
                const photo = tierProducts(r, catalog).find((p) => p.imageUrl)?.imageUrl ?? null;
                return (
                  <Pressable
                    key={r.id}
                    accessibilityRole="link"
                    onPress={() => router.navigate('/avantages')}
                    style={({ pressed }) => [styles.tilePress, { opacity: pressed ? 0.8 : 1 }]}
                  >
                    <Card style={styles.tile}>
                      <View style={[styles.tilePhotoBox, { backgroundColor: palette.background }]}>
                        {photo ? (
                          <Image
                            {...photoProps}
                            source={{ uri: photo }}
                            style={styles.tilePhoto}
                            contentFit="contain"
                            accessibilityIgnoresInvertColors
                          />
                        ) : (
                          <Icon name="gift" color={palette.textMuted} size={40} />
                        )}
                        <View style={[styles.costChip, { backgroundColor: palette.primary }]}>
                          <Text style={[styles.costText, { color: palette.onPrimary }]}>
                            {t.rewardCost(r.costPoints)}
                          </Text>
                        </View>
                      </View>
                      <Text
                        style={[styles.tileName, strongText(style), { color: palette.text }]}
                        numberOfLines={2}
                      >
                        {r.name}
                      </Text>
                    </Card>
                  </Pressable>
                );
              })}
            </View>
          </>
        ) : null}
        {club ? (
          member ? (
            <FidelityCard
              member={member}
              rewards={club.rewards}
              pointsPerEuro={club.pointsPerEuro}
            />
          ) : (
            <JoinCard welcomePoints={club.welcomePoints} />
          )
        ) : null}
      </View>
    </ScrollView>
  );
}

/**
 * Bandeau sombre du club sous l'en-tête : membre → club, points, « Salut … › » (Ma carte) ;
 * visiteur → « Rejoins le club · N points offerts › » (adhésion, dans Ma carte).
 */
function ClubStrip({ welcomePoints }: { welcomePoints: number }) {
  const { config, palette } = useTenant();
  const { member } = useLoyalty();
  const accent = onInk(palette);
  const ink = palette.background;
  const open = () => router.navigate('/carte');
  if (!member) {
    const label = h.joinClub(welcomePoints);
    return (
      <Pressable
        accessibilityRole="link"
        accessibilityLabel={label}
        onPress={open}
        style={[styles.strip, { backgroundColor: palette.text }]}
      >
        <Icon name="star" color={accent} size={18} />
        <Text style={[styles.stripText, styles.flex, { color: ink }]} numberOfLines={1}>
          {label}
        </Text>
        <Icon name="chevron" color={ink} size={16} />
      </Pressable>
    );
  }
  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={h.openCard(member.name, member.points)}
      onPress={open}
      style={[styles.strip, { backgroundColor: palette.text }]}
    >
      <Text style={[styles.stripClub, styles.flex, { color: ink }]} numberOfLines={1}>
        {h.club(config.tenant.name)}
      </Text>
      <View style={styles.stripPoints}>
        <Icon name="star" color={accent} size={16} />
        <Text style={[styles.stripText, { color: accent }]}>{h.memberPoints(member.points)}</Text>
      </View>
      <View style={styles.stripHello}>
        <Text style={[styles.stripText, { color: ink }]} numberOfLines={1}>
          {h.hello(member.name)}
        </Text>
        <Icon name="chevron" color={ink} size={16} />
      </View>
    </Pressable>
  );
}

/** Ligne de retrait : mode du panier et ville du restaurant, « Changer › » vers le choix. */
function PickupRow({ restaurant }: { restaurant: RestaurantDto }) {
  const { palette } = useTenant();
  const { cart } = useCart();
  const mode = cart.setup.mode === 'delivery' ? t.delivery : t.pickup;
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

/** Carrousel « La carte » : une vignette par catégorie, ouvre la carte sur cette catégorie. */
function Categories({
  restaurantId,
  categories,
}: {
  restaurantId: string;
  categories: readonly CategoryTile[];
}) {
  const { palette, style } = useTenant();
  const scaled = useScaled();
  return (
    <View style={styles.section}>
      <SectionHeader
        title={h.menuTitle}
        action={h.seeAll}
        onAction={() =>
          router.navigate({ pathname: '/r/[restaurantId]', params: { restaurantId } })
        }
      />
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.scroller}
        contentContainerStyle={styles.carousel}
      >
        {categories.map((c) => (
          <Pressable
            key={c.id}
            accessibilityRole="link"
            accessibilityLabel={h.category(c.name)}
            onPress={() =>
              router.navigate({
                pathname: '/r/[restaurantId]',
                params: { restaurantId, category: c.id },
              })
            }
            style={({ pressed }) => ({ opacity: pressed ? 0.8 : 1 })}
          >
            <Card style={[styles.category, { width: scaled(124) }]}>
              <View
                style={[
                  styles.categoryPhoto,
                  { height: scaled(96), backgroundColor: palette.background },
                ]}
              >
                {c.imageUrl ? (
                  <Image
                    {...photoProps}
                    source={{ uri: c.imageUrl }}
                    style={styles.categoryImage}
                    contentFit="contain"
                    accessibilityIgnoresInvertColors
                  />
                ) : (
                  <Icon name="burger" color={palette.textMuted} size={36} />
                )}
              </View>
              <Text
                style={[styles.categoryName, strongText(style), { color: palette.text }]}
                numberOfLines={2}
              >
                {c.name}
              </Text>
            </Card>
          </Pressable>
        ))}
      </ScrollView>
    </View>
  );
}

/**
 * Visuel de campagne de l'enseigne (ADR 0035) : pleine largeur, à ses propres proportions, sans
 * texte ajouté (l'affiche a le sien), toujours entier ; sur un écran bas, réduit et centré sur la
 * couleur de l'enseigne pour laisser « Commander » visible. Le toucher ouvre la commande.
 */
function HeroVisual({ url }: { url: string }) {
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
function Hero({ product }: { product: ProductDto | null }) {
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
  page: { paddingBottom: space.xxl },
  flex: { flex: 1 },
  header: {
    alignItems: 'center',
    paddingHorizontal: space.lg,
    paddingBottom: space.sm,
  },
  headerName: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  brandName: { fontSize: 18 },
  strip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingHorizontal: space.lg,
    minHeight: 44,
  },
  stripClub: { fontSize: 14, fontWeight: '800' },
  stripText: { fontSize: 14, fontWeight: '700' },
  stripPoints: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  stripHello: { flexDirection: 'row', alignItems: 'center', gap: 2, flexShrink: 1 },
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
  content: {
    padding: space.lg,
    gap: space.lg,
    maxWidth: 560,
    width: '100%',
    alignSelf: 'center',
  },
  orderButton: { minHeight: 56 },
  farewell: { padding: 14 },
  farewellInner: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  link: { minHeight: 44, justifyContent: 'center' },
  section: { gap: space.sm },
  // Le carrousel déborde des marges de la page pour montrer qu'il défile.
  scroller: { marginHorizontal: -space.lg },
  carousel: { gap: space.md, paddingHorizontal: space.lg, paddingBottom: space.xs },
  category: { width: 124, padding: space.sm, gap: space.sm },
  categoryPhoto: {
    height: 96,
    borderRadius: radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  categoryImage: { width: '92%', height: '92%' },
  categoryName: { fontSize: 14, lineHeight: 18, paddingHorizontal: 2, paddingBottom: 2 },
  grid: { flexDirection: 'row', gap: space.md },
  tilePress: { flex: 1 },
  tile: { flex: 1, padding: space.sm, gap: space.sm },
  tilePhotoBox: {
    aspectRatio: 1,
    borderRadius: radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  tilePhoto: { width: '88%', height: '88%' },
  costChip: {
    position: 'absolute',
    top: space.sm,
    left: space.sm,
    borderRadius: radius.pill,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  costText: { fontSize: 12, fontWeight: '800' },
  tileName: { fontSize: 15, lineHeight: 20, paddingHorizontal: space.xs, paddingBottom: space.xs },
});
