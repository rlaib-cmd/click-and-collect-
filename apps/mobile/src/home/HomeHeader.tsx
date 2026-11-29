import { StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { TenantLogo } from '@/components/TenantLogo';
import { space, strongText } from '@/components/ui';
import { useTenant } from '@/tenant/TenantProvider';

/** En-tête compact de l'accueil : logo centré, ou petit logo et nom de l'enseigne. */
export function HomeHeader() {
  const { config, palette, style } = useTenant();
  const insets = useSafeAreaInsets();
  return (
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
  );
}

const styles = StyleSheet.create({
  header: {
    alignItems: 'center',
    paddingHorizontal: space.lg,
    paddingBottom: space.sm,
  },
  headerName: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  brandName: { fontSize: 18 },
});
