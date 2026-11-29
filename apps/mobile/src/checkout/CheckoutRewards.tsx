import { messages } from '@splash360/i18n';
import { router } from 'expo-router';
import { Pressable, StyleSheet, Text } from 'react-native';
import { useCart } from '@/cart/CartProvider';
import { useLoyalty } from '@/loyalty/LoyaltyProvider';
import { takeReward, useRewardCatalog } from '@/loyalty/rewards';
import { useTenant } from '@/tenant/TenantProvider';
import { GiftsBox } from './GiftsBox';
import { checkoutStyles } from './styles';

/**
 * Cadeaux au récapitulatif (lot 11) : chaque palier débloqué propose ses produits ; une touche
 * ajoute le produit offert au panier (ou ouvre sa fiche s'il a des choix). Points recontrôlés
 * par le serveur. Hors connexion : estimation des points à gagner et lien vers le club.
 */
export function CheckoutRewards({
  onChange,
  notice,
  pointsEarned,
  totalCents,
}: {
  onChange: () => void;
  notice: string | null;
  pointsEarned: number | null;
  totalCents: number;
}) {
  const { palette, radii } = useTenant();
  const { program, member } = useLoyalty();
  const { cart, dispatch } = useCart();
  const catalog = useRewardCatalog(cart);
  if (!program?.enabled) return null;
  if (!member) {
    const estimate = Math.floor((totalCents * program.pointsPerEuro) / 100);
    return (
      <Pressable
        accessibilityRole="link"
        onPress={() => router.navigate('/carte')}
        style={[
          checkoutStyles.section,
          styles.box,
          { backgroundColor: palette.surface, borderRadius: radii.card },
        ]}
      >
        <Text style={{ color: palette.text, fontWeight: '700' }}>
          {messages.loyalty.joinToEarn(estimate)}
        </Text>
        <Text style={{ color: palette.accent, fontWeight: '700' }}>{messages.loyalty.join} →</Text>
      </Pressable>
    );
  }
  return (
    <GiftsBox
      program={program}
      member={member}
      chosen={cart.rewards}
      catalog={catalog}
      notice={notice}
      pointsEarned={pointsEarned}
      onRemove={(index) => {
        onChange();
        dispatch({ type: 'removeReward', index });
      }}
      onTake={(rewardId, product) => {
        onChange();
        takeReward({
          rewardId,
          product,
          restaurantId: cart.restaurantId ?? catalog.restaurantId,
          cart,
          dispatch,
        });
      }}
    />
  );
}

const styles = StyleSheet.create({
  box: { padding: 14, gap: 10 },
});
