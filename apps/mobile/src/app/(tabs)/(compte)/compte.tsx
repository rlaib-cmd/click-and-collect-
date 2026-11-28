import { formatFrenchPhone } from '@splash360/core';
import { messages } from '@splash360/i18n';
import { router, type Href } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAmbassador, useRestaurants } from '@/api/hooks';
import { AmbassadorAccountSection } from '@/ambassador/AmbassadorAccountSection';
import { useCart } from '@/cart/CartProvider';
import { type IconName } from '@/components/icons';
import { JoinForm } from '@/components/JoinForm';
import { TAB_BAR_CLEARANCE } from '@/components/layout';
import {
  Card,
  ListRow,
  ScreenTitle,
  onInk,
  pageBackground,
  radius,
  space,
  strongText,
} from '@/components/ui';
import { initials } from '@/lib/format';
import { useLoyalty } from '@/loyalty/LoyaltyProvider';
import { homeRestaurant } from '@/menu/featured';
import { proximitySupported } from '@/proximity/geofence';
import { useTenant } from '@/tenant/TenantProvider';

const t = messages.account;

interface Row {
  readonly icon: IconName;
  readonly title: string;
  readonly subtitle?: string | null;
  readonly href: Href;
}

/**
 * Mon compte (proposition de design) : avatar et prénom, coordonnées, restaurant, notifications,
 * puis commandes, codes promo, moyens de paiement, informations ; déconnexion et suppression.
 */
export default function AccountScreen() {
  const { palette, style } = useTenant();
  const { enabled, member, logout } = useLoyalty();
  const insets = useSafeAreaInsets();
  const { cart } = useCart();
  const restaurants = useRestaurants();
  const ambassador = useAmbassador();
  const restaurant =
    restaurants.data?.find((r) => r.id === cart.restaurantId) ??
    restaurants.data?.find((r) => r.id === homeRestaurant(restaurants.data));

  const profile: readonly Row[] = member
    ? [
        {
          icon: 'user',
          title: t.contact,
          subtitle: messages.profile.menuHint,
          href: '/mes-informations',
        },
        {
          icon: 'star',
          title: t.restaurant,
          subtitle: restaurant?.name ?? null,
          href: '/commander',
        },
        // Bons plans à proximité (lot 22) : application iOS et Android seulement.
        ...(proximitySupported
          ? [
              {
                icon: 'bell' as const,
                title: t.notifications,
                subtitle: messages.proximity.menuTitle,
                href: '/bons-plans' as const,
              },
            ]
          : []),
      ]
    : [];
  const more: readonly Row[] = [
    ...(member
      ? ([
          { icon: 'receipt', title: t.orders, subtitle: t.ordersHint, href: '/mes-commandes' },
          { icon: 'tag', title: t.promos, subtitle: t.promosHint, href: '/mes-codes-promo' },
          {
            icon: 'card',
            title: t.payments,
            subtitle: t.paymentsHint,
            href: '/moyens-de-paiement',
          },
          // Offres par SMS et e-mail, documents acceptés (RGPD, ADR 0032).
          {
            icon: 'lock',
            title: messages.consents.menuTitle,
            subtitle: messages.consents.menuHint,
            href: '/mes-preferences',
          },
        ] as const)
      : []),
    { icon: 'help', title: t.info, subtitle: t.infoHint, href: '/legal' },
  ];

  return (
    <ScrollView
      style={{ backgroundColor: pageBackground(palette) }}
      contentContainerStyle={[
        styles.content,
        { paddingTop: insets.top + space.xs, paddingBottom: TAB_BAR_CLEARANCE + space.xxl },
      ]}
      keyboardShouldPersistTaps="handled"
    >
      <ScreenTitle>{t.title}</ScreenTitle>

      {member ? (
        <Card style={styles.profile}>
          <View
            style={[styles.avatar, { backgroundColor: palette.text }]}
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
          >
            <Text style={[styles.initials, strongText(style), { color: onInk(palette) }]}>
              {initials(member.name)}
            </Text>
          </View>
          <View style={styles.identity}>
            <Text
              style={[styles.name, strongText(style), { color: palette.text }]}
              numberOfLines={1}
              accessibilityRole="header"
            >
              {member.name}
            </Text>
            <View style={[styles.stroke, { backgroundColor: palette.primary }]} />
            <Text style={{ color: palette.textMuted, fontSize: 14 }} numberOfLines={1}>
              {member.phone ? formatFrenchPhone(member.phone) : member.email}
            </Text>
            <Text style={[styles.points, { color: palette.text }]}>{t.points(member.points)}</Text>
          </View>
        </Card>
      ) : null}
      {!member && enabled ? <JoinForm /> : null}

      {profile.length > 0 ? <RowGroup rows={profile} /> : null}
      <RowGroup rows={more} />

      {member && ambassador.data?.enabled ? (
        <Card style={styles.ambassador}>
          <AmbassadorAccountSection />
        </Card>
      ) : null}

      {member ? (
        <Pressable accessibilityRole="button" onPress={logout} style={styles.textLink}>
          <Text style={[styles.logout, strongText(style), { color: palette.text }]}>
            {t.logoutLink}
          </Text>
        </Pressable>
      ) : null}

      {/* « Supprimer mon compte » (ADR 0028, App Store 5.1.1(v)) : discret, sous la déconnexion. */}
      {member ? (
        <Pressable
          accessibilityRole="link"
          onPress={() => router.push('/supprimer-mon-compte')}
          hitSlop={8}
          style={styles.textLink}
        >
          <Text style={{ color: palette.textMuted, fontSize: 14, textDecorationLine: 'underline' }}>
            {messages.accountDeletion.menuEntry}
          </Text>
        </Pressable>
      ) : null}
    </ScrollView>
  );
}

function RowGroup({ rows }: { rows: readonly Row[] }) {
  return (
    <Card>
      {rows.map((r, i) => (
        <ListRow
          key={r.title}
          icon={r.icon}
          title={r.title}
          subtitle={r.subtitle ?? null}
          onPress={() => router.push(r.href)}
          last={i === rows.length - 1}
        />
      ))}
    </Card>
  );
}

const AVATAR = 88;

const styles = StyleSheet.create({
  content: {
    paddingHorizontal: space.lg,
    gap: space.lg,
    maxWidth: 560,
    width: '100%',
    alignSelf: 'center',
  },
  profile: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.lg,
    padding: space.lg,
    borderRadius: radius.lg,
  },
  avatar: {
    width: AVATAR,
    height: AVATAR,
    borderRadius: AVATAR / 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  initials: { fontSize: 32, lineHeight: 40 },
  identity: { flex: 1, gap: 4 },
  name: { fontSize: 26, lineHeight: 32 },
  stroke: { width: 96, height: 5, borderRadius: 3, marginBottom: 4 },
  points: { fontSize: 14, fontWeight: '700' },
  ambassador: { paddingHorizontal: space.lg, paddingBottom: space.md },
  textLink: { alignSelf: 'center', minHeight: 44, justifyContent: 'center' },
  logout: { fontSize: 17, lineHeight: 22, textDecorationLine: 'underline' },
});
