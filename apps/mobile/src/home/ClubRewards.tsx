import type { LoyaltyRewardDto, ProductDto } from '@splash360/contracts';
import { messages } from '@splash360/i18n';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Icon } from '@/components/icons';
import { photoProps } from '@/components/photo';
import { Card, SectionHeader, radius, space, strongText } from '@/components/ui';
import { tierProducts } from '@/loyalty/rewards';
import { useTenant } from '@/tenant/TenantProvider';

const t = messages.loyalty;

/**
 * « À la carte du club » : les deux premiers paliers, chacun avec la photo d'un de ses produits
 * et son coût en points ; ouvre les Avantages.
 */
export function ClubRewards({
  rewards,
  catalog,
}: {
  rewards: readonly LoyaltyRewardDto[];
  catalog: { readonly categories: readonly { id: string; products: ProductDto[] }[] };
}) {
  const { palette, style } = useTenant();
  return (
    <>
      <SectionHeader
        title={t.rewardsTitle}
        action={messages.tabs.rewards}
        onAction={() => router.navigate('/avantages')}
      />
      <View style={styles.grid}>
        {rewards.slice(0, 2).map((r) => {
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
  );
}

const styles = StyleSheet.create({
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
