import { messages } from '@splash360/i18n';
import { useSegments } from 'expo-router';
import { Tabs, type BottomTabBarProps } from 'expo-router/js-tabs';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Defs, Path, Text as SvgText, TextPath } from 'react-native-svg';
import { Icon, type IconName } from '@/components/icons';
import { radius } from '@/components/ui/tokens';
import { useLoyalty } from '@/loyalty/LoyaltyProvider';
import { useTenant } from '@/tenant/TenantProvider';

/** Les cinq onglets de la barre ; `routes` : écrans qui allument l'onglet. */
const TABS: readonly {
  name: string;
  label: string;
  icon: IconName;
  loyalty: boolean;
  routes: readonly string[];
}[] = [
  { name: 'index', label: messages.tabs.home, icon: 'home', loyalty: false, routes: ['index'] },
  {
    name: 'carte',
    label: messages.tabs.card,
    icon: 'qr',
    loyalty: true,
    routes: ['carte', 'avantages'],
  },
  {
    name: '(commander)',
    label: messages.tabs.order,
    icon: 'bag',
    loyalty: false,
    routes: ['(commander)'],
  },
  {
    name: 'commandes',
    label: messages.tabs.orders,
    icon: 'receipt',
    loyalty: false,
    routes: ['commandes'],
  },
  {
    name: '(compte)',
    label: messages.tabs.account,
    icon: 'user',
    loyalty: false,
    routes: ['(compte)'],
  },
];

/** Écran du navigateur d'onglets absent de la barre : Avantages (ouvert depuis « Ma carte »). */
const HIDDEN = ['avantages'] as const;

/** Onglet allumé : le suivi d'une commande (dans le parcours de commande) allume « Commandes ». */
function activeTab(current: string | undefined, segments: readonly string[]): string | undefined {
  if (current === '(commander)' && segments.includes('order')) return 'commandes';
  return TABS.find((t) => current !== undefined && t.routes.includes(current))?.name;
}

/** Onglet central mis en avant : un rond aux couleurs de l'enseigne, au-dessus de la barre. */
const ORDER_TAB = '(commander)';
/** Diamètre du bouton « Commander » et hauteur dont il dépasse de la barre. */
const ORDER_SIZE = 76;
const ORDER_RISE = 28;
/** Arc du libellé, en haut du rond (rayon intérieur, sous le liseré). */
const ORDER_ARC_RADIUS = 27;
/** Police du libellé en arc : sans empattement partout (le web prendrait sinon une police à empattement). */
const ORDER_ARC_FONT = Platform.select({
  web: 'system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif',
  default: undefined,
});

/**
 * Barre à cinq onglets : Accueil, Ma carte, Commander (rond central, libellé en arc et sac),
 * Commandes, Compte. Sans club fidélité, « Ma carte » disparaît et le rond reste au milieu.
 * L'onglet actif porte une pastille aux couleurs de l'enseigne.
 */
function TabBar({ state, navigateToTab, insets }: BottomTabBarProps) {
  const { palette } = useTenant();
  const { enabled } = useLoyalty();
  const segments = useSegments();
  const current = activeTab(state.routes[state.index]?.name, segments);
  const visible = TABS.filter((t) => enabled || !t.loyalty);
  const center = visible.findIndex((t) => t.name === ORDER_TAB);
  const renderTab = (tab: (typeof TABS)[number]) => {
    const route = state.routes.find((r) => r.name === tab.name);
    if (!route) return null;
    const selected = current === tab.name;
    return (
      <Pressable
        key={tab.name}
        accessibilityRole="tab"
        accessibilityState={{ selected }}
        accessibilityLabel={tab.label}
        onPress={() => navigateToTab(route.key)}
        style={styles.tab}
      >
        <View style={[styles.pill, selected ? { backgroundColor: palette.primary } : null]}>
          <Icon
            name={tab.icon}
            color={selected ? palette.onPrimary : palette.textMuted}
            size={24}
          />
        </View>
        <Text
          style={[
            styles.label,
            {
              color: selected ? palette.text : palette.textMuted,
              fontWeight: selected ? '800' : '600',
            },
          ]}
          numberOfLines={1}
        >
          {tab.label}
        </Text>
      </Pressable>
    );
  };
  const orderRoute = state.routes.find((r) => r.name === ORDER_TAB);
  return (
    <View style={styles.wrap} pointerEvents="box-none" accessibilityRole="tablist">
      <View
        style={[
          styles.bar,
          {
            backgroundColor: palette.background,
            borderColor: palette.border,
            paddingBottom: Math.max(insets.bottom, 8),
          },
        ]}
      >
        <View style={styles.side}>{visible.slice(0, center).map(renderTab)}</View>
        <View style={styles.centerSlot} />
        <View style={styles.side}>{visible.slice(center + 1).map(renderTab)}</View>
      </View>
      {orderRoute ? (
        <OrderButton
          selected={current === ORDER_TAB}
          onPress={() => navigateToTab(orderRoute.key)}
        />
      ) : null}
    </View>
  );
}

/** Rond « Commander » : libellé en arc en haut, sac au centre, liseré de la couleur du fond. */
function OrderButton({ selected, onPress }: { selected: boolean; onPress: () => void }) {
  const { palette } = useTenant();
  const c = ORDER_SIZE / 2;
  const r = ORDER_ARC_RADIUS;
  return (
    <Pressable
      accessibilityRole="tab"
      accessibilityState={{ selected }}
      accessibilityLabel={messages.tabs.order}
      onPress={onPress}
      style={({ pressed }) => [
        styles.order,
        {
          backgroundColor: palette.primary,
          borderColor: palette.background,
          transform: [{ scale: pressed ? 0.95 : 1 }],
        },
      ]}
    >
      <Svg
        width={ORDER_SIZE}
        height={ORDER_SIZE}
        viewBox={`0 0 ${ORDER_SIZE} ${ORDER_SIZE}`}
        style={styles.orderArc}
        accessibilityElementsHidden
      >
        <Defs>
          <Path id="order-arc" d={`M ${c - r} ${c} A ${r} ${r} 0 0 1 ${c + r} ${c}`} />
        </Defs>
        <SvgText
          fill={palette.onPrimary}
          fontFamily={ORDER_ARC_FONT}
          fontSize={10}
          fontWeight="900"
          letterSpacing={0.6}
          textAnchor="middle"
        >
          <TextPath href="#order-arc" startOffset="50%">
            {messages.tabs.order.toUpperCase()}
          </TextPath>
        </SvgText>
      </Svg>
      <View style={styles.orderIcon}>
        <Icon name="bag" color={palette.onPrimary} size={28} />
      </View>
    </Pressable>
  );
}

export default function TabsLayout() {
  const { palette } = useTenant();
  return (
    <Tabs
      tabBar={(props) => <TabBar {...props} />}
      screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: palette.background } }}
    >
      {TABS.map((t) => (
        <Tabs.Screen key={t.name} name={t.name} options={{ title: t.label }} />
      ))}
      {HIDDEN.map((name) => (
        <Tabs.Screen key={name} name={name} />
      ))}
    </Tabs>
  );
}

const styles = StyleSheet.create({
  // Le rond dépasse de la barre, par-dessus le bas de l'écran (sur Android, seule la partie dans
  // la barre reçoit les appuis).
  wrap: { overflow: 'visible' },
  bar: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: 8,
  },
  side: { flex: 1, flexDirection: 'row' },
  centerSlot: { width: ORDER_SIZE + 8 },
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
    shadowOpacity: 0.18,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    elevation: 6,
  },
  orderArc: { position: 'absolute', top: -3, left: -3 },
  orderIcon: { marginTop: 10 },
  tab: { flex: 1, alignItems: 'center', gap: 3, minHeight: 48 },
  pill: {
    minWidth: 52,
    height: 32,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
  },
  label: { fontSize: 11 },
});
