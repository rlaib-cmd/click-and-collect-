import { messages } from '@splash360/i18n';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useMenu, useRestaurants } from '@/api/hooks';
import { OrderShortcuts } from '@/components/CurrentOrder';
import { AmbassadorCard } from '@/components/AmbassadorCard';
import { FeaturedProducts } from '@/components/FeaturedProducts';
import { FidelityCard, JoinCard } from '@/components/loyalty';
import { PrimaryButton, pageBackground, space } from '@/components/ui';
import { useCart } from '@/cart/CartProvider';
import { Categories } from '@/home/Categories';
import { ClubRewards } from '@/home/ClubRewards';
import { ClubStrip } from '@/home/ClubStrip';
import { FarewellCard } from '@/home/FarewellCard';
import { goOrder } from '@/home/goOrder';
import { Hero, HeroVisual } from '@/home/Hero';
import { HomeHeader } from '@/home/HomeHeader';
import { PickupRow } from '@/home/PickupRow';
import { useLoyalty } from '@/loyalty/LoyaltyProvider';
import { useRewardCatalog } from '@/loyalty/rewards';
import { categoryTiles, homeRestaurant } from '@/menu/featured';
import { homeHero } from '@/menu/hero';
import { useTenant } from '@/tenant/TenantProvider';

/**
 * Accueil (proposition de design) : en-tête compact au logo centré, bandeau du club, ligne de
 * retrait, visuel de campagne de l'enseigne (ADR 0035) ou produit à la une sur sa couleur,
 * « Commander », la carte par catégories, puis le club.
 */
export default function HomeScreen() {
  const { config, palette } = useTenant();
  const { program, member, farewell, dismissFarewell } = useLoyalty();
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
      <HomeHeader />

      {club ? <ClubStrip welcomePoints={club.welcomePoints} /> : null}
      {restaurant ? <PickupRow restaurant={restaurant} /> : null}

      {hero.kind === 'visual' ? <HeroVisual url={hero.url} /> : <Hero product={hero.product} />}

      <View style={styles.content}>
        <PrimaryButton
          label={messages.home.order}
          variant="ink"
          onPress={goOrder}
          style={styles.orderButton}
        />

        {farewell ? <FarewellCard farewell={farewell} onDismiss={dismissFarewell} /> : null}

        <OrderShortcuts />

        {restaurant && categories.length > 0 ? (
          <Categories restaurantId={restaurant.id} categories={categories} />
        ) : null}

        <AmbassadorCard />

        {/* Photos des produits mis en avant par la marque, pour tous les visiteurs. */}
        <FeaturedProducts />

        {club ? <ClubRewards rewards={club.rewards} catalog={catalog} /> : null}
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

const styles = StyleSheet.create({
  page: { paddingBottom: space.xxl },
  content: {
    padding: space.lg,
    gap: space.lg,
    maxWidth: 560,
    width: '100%',
    alignSelf: 'center',
  },
  orderButton: { minHeight: 56 },
});
