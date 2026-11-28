import type { ProductDto } from '@splash360/contracts';
import { messages } from '@splash360/i18n';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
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
  cardBackground,
  displayText,
  pageBackground,
  radius,
  space,
} from '@/components/ui';
import { useCart } from '@/cart/CartProvider';
import { farewellMessage } from '@/loyalty/account-deletion';
import { useLoyalty } from '@/loyalty/LoyaltyProvider';
import { tierProducts, useRewardCatalog } from '@/loyalty/rewards';
import { heroProduct, homeRestaurant } from '@/menu/featured';
import { useTenant } from '@/tenant/TenantProvider';

const t = messages.loyalty;

const goOrder = () => router.navigate({ pathname: '/commander', params: { mode: 'pickup' } });

/**
 * Accueil (proposition de design) : en-tête compact (logo, restaurant), produit à la une sur la
 * couleur de l'enseigne, grand bouton « Commander », « Ma dernière commande », puis le club.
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
  const hero = heroProduct(menu.data);

  return (
    <ScrollView
      style={{ backgroundColor: pageBackground(palette) }}
      contentContainerStyle={styles.page}
    >
      <View
        style={[
          styles.header,
          { paddingTop: insets.top + space.md, backgroundColor: palette.background },
        ]}
      >
        <View style={styles.headerLogo}>
          {config.theme.logoUrl ? (
            <TenantLogo size={38} wide />
          ) : (
            <View style={styles.headerName}>
              <TenantLogo size={38} />
              <Text
                style={[styles.brandName, displayText(style), { color: palette.text }]}
                accessibilityRole="header"
              >
                {config.tenant.name}
              </Text>
            </View>
          )}
        </View>
        {restaurant ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={messages.home.restaurant(restaurant.name)}
            onPress={() => router.navigate('/commander')}
            style={styles.restaurant}
            hitSlop={6}
          >
            <Icon name="pin" color={palette.text} size={18} />
            <Text style={[styles.restaurantName, { color: palette.text }]} numberOfLines={1}>
              {restaurant.name}
            </Text>
          </Pressable>
        ) : null}
      </View>

      <Hero product={hero} />

      <View style={styles.content}>
        <PrimaryButton
          label={messages.home.order}
          variant="ink"
          onPress={() => router.navigate('/commander')}
          style={styles.orderButton}
        />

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

        {member ? (
          <Text style={[styles.hello, displayText(style), { color: palette.text }]}>
            {t.hello(member.name)}
          </Text>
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
                        style={[styles.tileName, displayText(style), { color: palette.text }]}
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
 * Bloc à la une, pleine largeur, sur la couleur de l'enseigne : nom du produit en très grand et
 * sa photo ; sans photo sur la carte, le nom de l'enseigne et sa signature.
 */
function Hero({ product }: { product: ProductDto | null }) {
  const { config, palette, style } = useTenant();
  const title = product?.name ?? config.tenant.name;
  const long = title.length > 18;
  return (
    <View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={product ? messages.home.hero(product.name) : messages.home.order}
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
          numberOfLines={3}
        >
          {title}
        </Text>
        {!product && config.theme.tagline ? (
          <Text style={[styles.tagline, { color: palette.onPrimary }]}>{config.theme.tagline}</Text>
        ) : null}
        {product?.imageUrl ? (
          <View style={[styles.heroPhotoBox, { backgroundColor: cardBackground(palette) }]}>
            <Image
              source={{ uri: product.imageUrl }}
              style={styles.heroPhoto}
              contentFit="contain"
              accessibilityIgnoresInvertColors
            />
          </View>
        ) : null}
      </Pressable>
      <CheckerBand />
    </View>
  );
}

const styles = StyleSheet.create({
  page: { paddingBottom: space.xxl },
  header: {
    paddingHorizontal: space.lg,
    paddingBottom: space.md,
    gap: space.xs,
  },
  headerLogo: { alignItems: 'flex-start' },
  headerName: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  brandName: { fontSize: 24, lineHeight: 30 },
  restaurant: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 32 },
  restaurantName: { fontSize: 16, fontWeight: '600', flexShrink: 1 },
  hero: {
    paddingHorizontal: space.lg,
    paddingTop: space.lg,
    paddingBottom: space.xl,
    gap: space.md,
  },
  heroTitle: { fontSize: 64, lineHeight: 70 },
  heroTitleLong: { fontSize: 50, lineHeight: 56 },
  tagline: { fontSize: 17, fontWeight: '600' },
  heroPhotoBox: {
    height: 240,
    borderRadius: radius.lg,
    padding: space.md,
    overflow: 'hidden',
  },
  heroPhoto: { width: '100%', height: '100%' },
  content: {
    padding: space.lg,
    gap: space.lg,
    maxWidth: 560,
    width: '100%',
    alignSelf: 'center',
  },
  orderButton: { minHeight: 60 },
  farewell: { padding: 14 },
  farewellInner: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  hello: { fontSize: 22, lineHeight: 28, marginTop: space.sm },
  link: { minHeight: 44, justifyContent: 'center' },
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
  tileName: { fontSize: 18, lineHeight: 23, paddingHorizontal: space.xs, paddingBottom: space.xs },
});
