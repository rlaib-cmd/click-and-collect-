import { Image } from 'expo-image';
import { StyleSheet, View } from 'react-native';
import { photoProps } from '@/components/photo';
import { cardBackground, radius } from '@/components/ui';
import { useScaled } from '@/lib/useScaled';
import { useTenant } from '@/tenant/TenantProvider';

/** Photo du produit, entière, dans un cadre arrondi à la hauteur adaptée à l'écran. */
export function ProductPhoto({ url }: { url: string }) {
  const { palette } = useTenant();
  const scaled = useScaled();
  return (
    <View
      style={[
        styles.photoBox,
        {
          height: scaled(260),
          borderRadius: radius.lg,
          backgroundColor: cardBackground(palette),
        },
      ]}
    >
      <Image
        {...photoProps}
        source={{ uri: url }}
        style={styles.photo}
        contentFit="contain"
        accessibilityIgnoresInvertColors
      />
    </View>
  );
}

const styles = StyleSheet.create({
  photoBox: { height: 260, padding: 12, overflow: 'hidden' },
  photo: { width: '100%', height: '100%' },
});
