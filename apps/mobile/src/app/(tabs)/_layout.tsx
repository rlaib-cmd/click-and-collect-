import { messages } from '@splash360/i18n';
import { useSegments } from 'expo-router';
import { Tabs, type BottomTabBarProps } from 'expo-router/js-tabs';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { useCart } from '@/cart/CartProvider';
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
/**
 * Bouton « Commander » : rond foncé cerclé de la couleur de l'enseigne, posé dans une encoche
 * de la barre. `ORDER_SIZE` liseré compris ; il dépasse de `ORDER_RISE` au-dessus de la barre.
 */
const ORDER_SIZE = 62;
const ORDER_RISE = 28;
/** Encoche : demi-largeur en haut, profondeur, et écart des courbes. */
const NOTCH_HALF = 46;
const NOTCH_DEPTH = 40;
const NOTCH_CURVE = 32;

/**
 * Barre à cinq onglets : Accueil, Ma carte, Commander (rond central dans une encoche),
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
  const [size, setSize] = useState({ width: 0, height: 0 });
  return (
    <View style={styles.wrap} pointerEvents="box-none" accessibilityRole="tablist">
      <View
        style={[styles.bar, { paddingBottom: Math.max(insets.bottom, 8) }]}
        onLayout={(e) =>
          setSize({ width: e.nativeEvent.layout.width, height: e.nativeEvent.layout.height })
        }
      >
        {size.width > 0 ? <NotchedBackground {...size} /> : null}
        <View style={styles.side}>{visible.slice(0, center).map(renderTab)}</View>
        <View style={styles.centerSlot}>
          <Text
            style={[
              styles.orderLabel,
              { color: current === ORDER_TAB ? palette.text : palette.textMuted },
            ]}
            numberOfLines={1}
            accessibilityElementsHidden
            importantForAccessibility="no"
          >
            {messages.tabs.order}
          </Text>
        </View>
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

/** Fond de la barre avec l'encoche du bouton central, filet du haut compris. */
function NotchedBackground({ width, height }: { width: number; height: number }) {
  const { palette } = useTenant();
  const c = width / 2;
  const edge =
    `M 0 0.5 H ${c - NOTCH_HALF} ` +
    `C ${c - NOTCH_CURVE} 0.5 ${c - NOTCH_CURVE} ${NOTCH_DEPTH} ${c} ${NOTCH_DEPTH} ` +
    `S ${c + NOTCH_CURVE} 0.5 ${c + NOTCH_HALF} 0.5 H ${width}`;
  return (
    <Svg
      width={width}
      height={height}
      style={styles.notch}
      pointerEvents="none"
      accessibilityElementsHidden
    >
      <Path d={`${edge} V ${height} H 0 Z`} fill={palette.background} />
      <Path d={edge} fill="none" stroke={palette.border} strokeWidth={1} />
    </Svg>
  );
}

/**
 * Bouton « Commander » : rond foncé (couleur du texte de l'enseigne) cerclé de sa couleur, sac de
 * la même couleur, posé dans l'encoche ; nombre d'articles du panier en pastille.
 */
function OrderButton({ selected, onPress }: { selected: boolean; onPress: () => void }) {
  const { palette } = useTenant();
  const { count } = useCart();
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
    paddingTop: 8,
  },
  side: { flex: 1, flexDirection: 'row' },
  centerSlot: { width: NOTCH_HALF * 2, alignItems: 'center', paddingTop: NOTCH_DEPTH - 5 },
  orderLabel: { fontSize: 11, fontWeight: '800' },
  notch: { position: 'absolute', top: 0, left: 0 },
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
