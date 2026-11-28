import { messages } from '@splash360/i18n';
import { useSegments } from 'expo-router';
import { Tabs, type BottomTabBarProps } from 'expo-router/js-tabs';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Icon, type IconName } from '@/components/icons';
import { radius } from '@/components/ui/tokens';
import { useLoyalty } from '@/loyalty/LoyaltyProvider';
import { useTenant } from '@/tenant/TenantProvider';

/** Les quatre onglets de la barre ; `routes` : écrans qui allument l'onglet. */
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

/** Écrans du navigateur d'onglets absents de la barre : Avantages et le parcours de commande. */
const HIDDEN = ['avantages', '(commander)'] as const;

/**
 * Onglet allumé : le parcours de commande dépend de l'accueil (« Commander »), sauf le suivi d'une
 * commande qui allume « Commandes ».
 */
function activeTab(current: string | undefined, segments: readonly string[]): string | undefined {
  if (current === '(commander)') return segments.includes('order') ? 'commandes' : 'index';
  return TABS.find((t) => current !== undefined && t.routes.includes(current))?.name;
}

/**
 * Barre à quatre onglets (proposition de design) : Accueil, Ma carte, Commandes, Mon compte.
 * Sans club fidélité, « Ma carte » disparaît. L'onglet actif porte une pastille aux couleurs de
 * l'enseigne.
 */
function TabBar({ state, navigateToTab, insets }: BottomTabBarProps) {
  const { palette } = useTenant();
  const { enabled } = useLoyalty();
  const segments = useSegments();
  const current = activeTab(state.routes[state.index]?.name, segments);
  const visible = TABS.filter((t) => enabled || !t.loyalty);
  return (
    <View
      style={[
        styles.bar,
        {
          backgroundColor: palette.background,
          borderColor: palette.border,
          paddingBottom: Math.max(insets.bottom, 8),
        },
      ]}
      accessibilityRole="tablist"
    >
      {visible.map((tab) => {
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
      })}
    </View>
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
  bar: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: 8,
  },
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
