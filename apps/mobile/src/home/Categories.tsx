import { messages } from '@splash360/i18n';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Icon } from '@/components/icons';
import { photoProps } from '@/components/photo';
import { Card, SectionHeader, radius, space, strongText } from '@/components/ui';
import { useScaled } from '@/lib/useScaled';
import type { CategoryTile } from '@/menu/featured';
import { useTenant } from '@/tenant/TenantProvider';

const h = messages.home;

/** Carrousel « La carte » : une vignette par catégorie, ouvre la carte sur cette catégorie. */
export function Categories({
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

const styles = StyleSheet.create({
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
});
