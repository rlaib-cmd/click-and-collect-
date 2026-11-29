import { messages } from '@splash360/i18n';
import { useSegments } from 'expo-router';
import { Tabs, type BottomTabBarProps } from 'expo-router/js-tabs';
import { parseHex } from '@splash360/theme';
import { useEffect, useRef } from 'react';
import {
  AccessibilityInfo,
  Animated,
  Easing,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import Svg, { Defs, Ellipse, LinearGradient, Rect, Stop } from 'react-native-svg';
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
/** Bouton « Commander » : carré arrondi de `ORDER_SIZE`, dépassant de `ORDER_RISE` au-dessus de la barre. */
const ORDER_SIZE = 60;
const ORDER_RISE = 28;
const ORDER_RADIUS = 22;

/**
 * Barre à cinq onglets : Accueil, Ma carte, Commander (bouton central en relief),
 * Commandes, Compte. Sans club fidélité, « Ma carte » disparaît et le bouton reste au milieu.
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

/**
 * Bouton « Commander » : carré arrondi en relief aux couleurs de l'enseigne (dégradé, reflet,
 * liseré clair), halo qui respire doucement, sac et nombre d'articles du panier. Sans animation
 * si l'appareil demande de réduire les animations.
 */
function OrderButton({ selected, onPress }: { selected: boolean; onPress: () => void }) {
  const { palette } = useTenant();
  const { count } = useCart();
  const pulse = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    let loop: Animated.CompositeAnimation | null = null;
    let cancelled = false;
    void AccessibilityInfo.isReduceMotionEnabled().then((reduce) => {
      if (reduce || cancelled) return;
      loop = Animated.loop(
        Animated.sequence([
          Animated.timing(pulse, {
            toValue: 1,
            duration: 1800,
            easing: Easing.out(Easing.quad),
            useNativeDriver: true,
          }),
          Animated.delay(900),
          Animated.timing(pulse, { toValue: 0, duration: 0, useNativeDriver: true }),
        ]),
      );
      loop.start();
    });
    return () => {
      cancelled = true;
      loop?.stop();
    };
  }, [pulse]);
  const deep = shade(palette.primary, 0.14);
  return (
    <View style={styles.orderWrap} pointerEvents="box-none">
      <Animated.View
        pointerEvents="none"
        style={[
          styles.orderHalo,
          {
            backgroundColor: palette.primary,
            opacity: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.45, 0] }),
            transform: [
              { scale: pulse.interpolate({ inputRange: [0, 1], outputRange: [1, 1.45] }) },
            ],
          },
        ]}
      />
      <Pressable
        accessibilityRole="tab"
        accessibilityState={{ selected }}
        accessibilityLabel={count > 0 ? messages.tabs.orderWithItems(count) : messages.tabs.order}
        onPress={onPress}
        style={({ pressed }) => [
          styles.order,
          {
            borderColor: palette.background,
            shadowColor: deep,
            transform: [{ scale: pressed ? 0.92 : 1 }, { rotate: pressed ? '-4deg' : '0deg' }],
          },
        ]}
      >
        <Svg
          width={ORDER_SIZE}
          height={ORDER_SIZE}
          style={StyleSheet.absoluteFill}
          accessibilityElementsHidden
        >
          <Defs>
            <LinearGradient id="order-fill" x1="0" y1="0" x2="1" y2="1">
              <Stop offset="0" stopColor={palette.primary} />
              <Stop offset="1" stopColor={deep} />
            </LinearGradient>
          </Defs>
          <Rect
            width={ORDER_SIZE}
            height={ORDER_SIZE}
            rx={ORDER_RADIUS - 3}
            fill="url(#order-fill)"
          />
          {/* Reflet en haut à gauche : effet de relief. */}
          <Ellipse
            cx={ORDER_SIZE * 0.36}
            cy={ORDER_SIZE * 0.15}
            rx={ORDER_SIZE * 0.26}
            ry={ORDER_SIZE * 0.06}
            fill="#FFFFFF"
            opacity={0.35}
          />
        </Svg>
        <View style={styles.orderIcon}>
          <Icon name="bag" color={palette.onPrimary} size={30} />
        </View>
        {count > 0 ? (
          <View
            style={[
              styles.badge,
              { backgroundColor: palette.text, borderColor: palette.background },
            ]}
          >
            <Text style={[styles.badgeText, { color: palette.background }]}>
              {count > 99 ? '99+' : count}
            </Text>
          </View>
        ) : null}
      </Pressable>
    </View>
  );
}

/** Couleur assombrie (mélange avec du noir) pour le dégradé du bouton. */
function shade(hex: string, amount: number): string {
  try {
    const { r, g, b } = parseHex(hex);
    const f = (v: number) =>
      Math.round(v * (1 - amount))
        .toString(16)
        .padStart(2, '0');
    return `#${f(r)}${f(g)}${f(b)}`;
  } catch {
    return hex;
  }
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
  centerSlot: { width: ORDER_SIZE + 20, alignItems: 'center', paddingTop: 35 },
  orderLabel: { fontSize: 11, fontWeight: '900', letterSpacing: 0.3 },
  orderWrap: {
    position: 'absolute',
    top: -ORDER_RISE,
    alignSelf: 'center',
    width: ORDER_SIZE,
    height: ORDER_SIZE,
  },
  orderHalo: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    borderRadius: ORDER_RADIUS,
  },
  order: {
    width: ORDER_SIZE,
    height: ORDER_SIZE,
    borderRadius: ORDER_RADIUS,
    borderWidth: 3,
    overflow: 'visible',
    alignItems: 'center',
    justifyContent: 'center',
    shadowOpacity: 0.45,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 5 },
    elevation: 8,
  },
  badge: {
    position: 'absolute',
    top: -7,
    right: -7,
    minWidth: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    paddingHorizontal: 5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: { fontSize: 11, fontWeight: '900' },
  // Au-dessus du fond dessiné (positionné) du bouton.
  orderIcon: { zIndex: 1 },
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
