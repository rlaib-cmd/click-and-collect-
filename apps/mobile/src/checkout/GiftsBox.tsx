import type { LoyaltyMemberDto, LoyaltyProgramDto, ProductDto } from '@splash360/contracts';
import { messages } from '@splash360/i18n';
import { Image } from 'expo-image';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { CartReward } from '@/cart/cart';
import { titleStyle } from '@/components/brand';
import { photoProps } from '@/components/photo';
import { usablePoints } from '@/loyalty/points';
import { tierProducts } from '@/loyalty/rewards';
import { useTenant } from '@/tenant/TenantProvider';
import { checkoutStyles } from './styles';

const t = messages.loyalty;

/** Programme de fidélité actif. */
export type ActiveProgram = Extract<LoyaltyProgramDto, { enabled: true }>;

/** Produits de la carte où choisir les cadeaux (voir `useRewardCatalog`). */
export interface GiftCatalog {
  readonly products: ReadonlyMap<string, ProductDto>;
  readonly categories: readonly { id: string; products: ProductDto[] }[];
}

/**
 * Cadeaux au récapitulatif (lots 11 et 28), pour un membre du club : cadeaux déjà choisis (avec
 * « Retirer »), points encore libres, puis chaque palier : débloqué, il propose ses produits ;
 * sinon, grisé avec les points qui manquent. Les points sont recontrôlés par le serveur.
 */
export function GiftsBox({
  program,
  member,
  chosen,
  catalog,
  notice,
  pointsEarned,
  onRemove,
  onTake,
}: {
  program: ActiveProgram;
  member: LoyaltyMemberDto;
  chosen: readonly CartReward[];
  catalog: GiftCatalog;
  notice: string | null;
  pointsEarned: number | null;
  onRemove: (index: number) => void;
  onTake: (rewardId: string, product: ProductDto) => void;
}) {
  const { palette, radii, style: brand } = useTenant();
  // Points encore libres une fois les cadeaux choisis déduits (lot 28) ; le serveur recontrôle.
  const chosenPoints = chosen.reduce(
    (sum, g) => sum + (program.rewards.find((r) => r.id === g.rewardId)?.costPoints ?? 0),
    0,
  );
  const left = Math.max(0, usablePoints(member) - chosenPoints);
  const productName = (id: string) => catalog.products.get(id)?.name ?? '';
  return (
    <View
      style={[
        checkoutStyles.section,
        styles.box,
        { backgroundColor: palette.surface, borderRadius: radii.card },
      ]}
    >
      <View style={styles.head}>
        <Text style={[checkoutStyles.h2, titleStyle(brand), { color: palette.text }]}>
          {t.useReward}
        </Text>
        <Text style={{ color: palette.text, fontWeight: '700' }}>{t.points(member.points)}</Text>
      </View>
      {member.reservedPoints > 0 ? (
        <Text style={{ color: palette.textMuted, fontSize: 13 }}>
          {t.reserved(member.reservedPoints)}
        </Text>
      ) : null}
      {chosen.length > 0 ? (
        <View style={styles.chosen}>
          <Text style={{ color: palette.text, fontWeight: '800' }}>{t.giftsChosen}</Text>
          {chosen.map((g, index) => {
            const tier = program.rewards.find((r) => r.id === g.rewardId);
            const name = productName(g.productId);
            return (
              <View key={`${g.rewardId}-${g.productId}-${index}`} style={styles.chosenRow}>
                <Text style={{ color: palette.text, flex: 1 }}>
                  🎁 {t.giftLine(tier?.name ?? '', name, tier?.costPoints ?? 0)}
                </Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t.giftRemoveLabel(name)}
                  hitSlop={8}
                  onPress={() => onRemove(index)}
                >
                  <Text style={{ color: palette.accent, fontWeight: '700' }}>{t.giftRemove}</Text>
                </Pressable>
              </View>
            );
          })}
          <Text style={{ color: palette.loyalty, fontWeight: '700' }}>{t.pointsLeft(left)}</Text>
        </View>
      ) : null}
      {[...program.rewards]
        .sort((x, y) => x.costPoints - y.costPoints)
        .map((r) => {
          const missing = Math.max(0, r.costPoints - left);
          const unlocked = missing === 0;
          const inTier = chosen.filter((g) => g.rewardId === r.id);
          const open = unlocked || inTier.length > 0;
          return (
            <View
              key={r.id}
              style={[
                styles.tier,
                {
                  borderRadius: radii.card,
                  borderColor: open ? palette.loyalty : palette.border,
                  borderWidth: open ? 2 : 1,
                  backgroundColor: open ? palette.background : 'transparent',
                  opacity: open ? 1 : 0.5,
                },
              ]}
            >
              <Text style={{ color: palette.text, fontWeight: '800' }}>
                {t.tierTitle(r.costPoints)} · {r.name}
              </Text>
              {open ? (
                <>
                  <Text style={{ color: palette.loyalty, fontSize: 12, fontWeight: '700' }}>
                    {unlocked ? t.giftPick : t.rewardTooExpensive(missing)}
                  </Text>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                    <View style={styles.giftRow}>
                      {tierProducts(r, catalog).map((p) => (
                        <GiftButton
                          key={p.id}
                          product={p}
                          count={inTier.filter((g) => g.productId === p.id).length}
                          unlocked={unlocked}
                          onPress={() => onTake(r.id, p)}
                        />
                      ))}
                    </View>
                  </ScrollView>
                </>
              ) : (
                <Text style={{ color: palette.textMuted, fontSize: 12 }}>
                  {t.rewardTooExpensive(missing)}
                </Text>
              )}
            </View>
          );
        })}
      {notice ? (
        <Text style={{ color: palette.accent, fontWeight: '600' }} accessibilityRole="alert">
          {notice}
        </Text>
      ) : null}
      {pointsEarned !== null ? (
        <Text style={{ color: palette.text, fontWeight: '600' }}>{t.willEarn(pointsEarned)}</Text>
      ) : null}
    </View>
  );
}

/** Produit d'un palier : touché, il est ajouté offert ; « ✓ Offert » s'il l'est déjà. */
function GiftButton({
  product,
  count,
  unlocked,
  onPress,
}: {
  product: ProductDto;
  count: number;
  unlocked: boolean;
  onPress: () => void;
}) {
  const { palette, radii } = useTenant();
  const on = count > 0;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: on, disabled: !unlocked }}
      accessibilityLabel={`${product.name}${on ? `, ${t.giftCount(count)}` : ''}`}
      disabled={!unlocked}
      onPress={onPress}
      style={[
        styles.gift,
        {
          borderRadius: radii.button,
          borderColor: palette.loyalty,
          backgroundColor: on ? palette.loyalty : palette.background,
          opacity: unlocked || on ? 1 : 0.5,
        },
      ]}
    >
      {product.imageUrl ? (
        <Image
          {...photoProps}
          source={{ uri: product.imageUrl }}
          style={styles.giftImage}
          contentFit="contain"
          accessibilityIgnoresInvertColors
        />
      ) : null}
      <Text style={{ color: on ? palette.onLoyalty : palette.text, fontWeight: '700' }}>
        {product.name}
        {on ? ` ${t.giftCount(count)}` : ''}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  box: { padding: 14, gap: 10 },
  head: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  tier: { paddingHorizontal: 14, paddingVertical: 10, minHeight: 44, gap: 6 },
  giftRow: { flexDirection: 'row', gap: 8 },
  chosen: { gap: 6 },
  chosenRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  gift: {
    borderWidth: 2,
    paddingHorizontal: 10,
    paddingVertical: 6,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 44,
  },
  giftImage: { width: 36, height: 36 },
});
