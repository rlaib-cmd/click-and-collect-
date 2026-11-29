import { messages } from '@splash360/i18n';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Icon } from '@/components/icons';
import { useTenant } from '@/tenant/TenantProvider';

/**
 * Bouton « Commander » : rond foncé cerclé de la couleur de l'enseigne, posé dans une encoche
 * de la barre. `ORDER_SIZE` liseré compris ; il dépasse de `ORDER_RISE` au-dessus de la barre.
 */
const ORDER_SIZE = 62;
const ORDER_RISE = 28;

/**
 * Bouton « Commander » : rond foncé (couleur du texte de l'enseigne) cerclé de sa couleur, sac de
 * la même couleur, posé dans l'encoche ; nombre d'articles du panier (`count`) en pastille.
 */
export function OrderButton({
  selected,
  count,
  onPress,
}: {
  selected: boolean;
  count: number;
  onPress: () => void;
}) {
  const { palette } = useTenant();
  return (
    <Pressable
      accessibilityRole="tab"
      accessibilityState={{ selected }}
      accessibilityLabel={count > 0 ? messages.tabs.orderWithItems(count) : messages.tabs.order}
      onPress={onPress}
      style={({ pressed }) => [
        styles.order,
        {
          backgroundColor: palette.text,
          borderColor: palette.primary,
          transform: [{ scale: pressed ? 0.93 : 1 }],
        },
      ]}
    >
      <Icon name="bag" color={palette.primary} size={30} />
      {count > 0 ? (
        <View
          style={[styles.badge, { backgroundColor: palette.primary, borderColor: palette.text }]}
        >
          <Text style={[styles.badgeText, { color: palette.onPrimary }]}>
            {count > 99 ? '99+' : count}
          </Text>
        </View>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  order: {
    position: 'absolute',
    top: -ORDER_RISE,
    alignSelf: 'center',
    width: ORDER_SIZE,
    height: ORDER_SIZE,
    borderRadius: ORDER_SIZE / 2,
    borderWidth: 3,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOpacity: 0.3,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
    elevation: 8,
  },
  badge: {
    position: 'absolute',
    top: -5,
    right: -5,
    minWidth: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    paddingHorizontal: 5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: { fontSize: 11, fontWeight: '900' },
});
