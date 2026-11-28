import { messages } from '@splash360/i18n';
import { router } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useOrderTracking } from '@/api/hooks';
import { ACTIVE_FOR_MS, FINISHED, useSavedOrders } from '@/components/CurrentOrder';
import { Icon } from '@/components/icons';
import { TAB_BAR_CLEARANCE } from '@/components/layout';
import { OrderTicket } from '@/components/OrderTicket';
import {
  Card,
  ListRow,
  PrimaryButton,
  ScreenTitle,
  displayText,
  pageBackground,
  space,
} from '@/components/ui';
import { useLoyalty } from '@/loyalty/LoyaltyProvider';
import type { SavedOrder } from '@/orders/storage';
import { useTenant } from '@/tenant/TenantProvider';

const t = messages.orders;
const MAX_PREVIOUS = 5;

const openOrder = (orderId: string) =>
  router.push({ pathname: '/order/[orderId]', params: { orderId, from: 'history' } });

/**
 * Onglet « Commandes » (proposition de design) : la commande du jour en ticket (statut, numéro,
 * comptoir), puis les commandes précédentes de cet appareil et l'historique du membre.
 */
export default function OrdersTab() {
  const { palette } = useTenant();
  const { member } = useLoyalty();
  const insets = useSafeAreaInsets();
  const orders = useSavedOrders();
  const latest = orders[0];
  const recent =
    latest && Date.now() - Date.parse(latest.createdAt) < ACTIVE_FOR_MS ? latest : undefined;
  const tracking = useOrderTracking(recent?.orderId ?? '', recent?.accessToken ?? null, {
    bannerOnly: true,
  });
  const live = recent && tracking.data && !FINISHED.includes(tracking.data.status);
  const previous = orders.filter((o) => !live || o.orderId !== recent.orderId);

  return (
    <ScrollView
      style={{ backgroundColor: pageBackground(palette) }}
      contentContainerStyle={[
        styles.content,
        { paddingTop: insets.top + space.lg, paddingBottom: TAB_BAR_CLEARANCE + space.xxl },
      ]}
    >
      <ScreenTitle>{live ? t.current : t.title}</ScreenTitle>

      {live && tracking.data ? (
        <>
          <Pressable
            accessibilityRole="button"
            accessibilityHint={t.details}
            onPress={() => openOrder(recent.orderId)}
          >
            <OrderTicket order={tracking.data} restaurantName={recent.restaurantName} />
          </Pressable>
          <PointsRow order={recent} />
        </>
      ) : null}

      {previous.length === 0 && !live ? <Empty /> : null}

      {previous.length > 0 || member ? (
        <View style={styles.section}>
          {live ? <SectionLabel>{t.previous}</SectionLabel> : null}
          <Card>
            {previous.slice(0, MAX_PREVIOUS).map((o, i, list) => (
              <ListRow
                key={o.orderId}
                icon="receipt"
                title={messages.current.title(o.number)}
                subtitle={orderSubtitle(o)}
                onPress={() => openOrder(o.orderId)}
                last={i === list.length - 1 && !member}
              />
            ))}
            {member ? (
              <ListRow
                icon="star"
                title={t.seeAll}
                onPress={() => router.push('/mes-commandes')}
                last
              />
            ) : null}
          </Card>
        </View>
      ) : null}
    </ScrollView>
  );
}

function orderSubtitle(o: SavedOrder): string {
  const date = new Date(o.createdAt).toLocaleDateString('fr-FR', {
    day: 'numeric',
    month: 'short',
  });
  return [date, o.summary].filter(Boolean).join(' · ');
}

/** « + 18 points » (points annoncés à la commande), sinon « Détail de la commande ». */
function PointsRow({ order }: { order: SavedOrder }) {
  const { palette, style } = useTenant();
  const points = order.pointsEarned ?? 0;
  const label = points > 0 ? t.pointsEarned(points) : t.details;
  return (
    <Card>
      <Pressable
        accessibilityRole="link"
        accessibilityLabel={label}
        onPress={() => openOrder(order.orderId)}
        style={styles.pointsRow}
      >
        <Icon name="receipt" color={palette.text} size={28} />
        <Text style={[styles.pointsText, displayText(style), { color: palette.text }]}>
          {label}
        </Text>
        <Icon name="chevron" color={palette.text} size={20} />
      </Pressable>
    </Card>
  );
}

function SectionLabel({ children }: { children: string }) {
  const { palette, style } = useTenant();
  return (
    <Text
      style={[styles.sectionLabel, displayText(style), { color: palette.text }]}
      accessibilityRole="header"
    >
      {children}
    </Text>
  );
}

function Empty() {
  const { palette, style } = useTenant();
  return (
    <Card style={styles.empty}>
      <View style={[styles.emptyIcon, { backgroundColor: palette.primary }]}>
        <Icon name="receipt" color={palette.onPrimary} size={44} />
      </View>
      <Text style={[styles.emptyTitle, displayText(style), { color: palette.text }]}>
        {t.emptyTitle}
      </Text>
      <Text style={[styles.emptyHint, { color: palette.textMuted }]}>{t.emptyHint}</Text>
      <PrimaryButton
        label={t.orderNow}
        variant="ink"
        onPress={() => router.navigate('/commander')}
        style={styles.emptyButton}
      />
    </Card>
  );
}

const styles = StyleSheet.create({
  content: {
    paddingHorizontal: space.lg,
    gap: space.lg,
    maxWidth: 520,
    width: '100%',
    alignSelf: 'center',
  },
  section: { gap: space.sm, marginTop: space.sm },
  sectionLabel: { fontSize: 20, lineHeight: 28 },
  pointsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.lg,
    paddingHorizontal: space.lg,
    minHeight: 68,
  },
  pointsText: { flex: 1, fontSize: 26, lineHeight: 34 },
  empty: { alignItems: 'center', padding: space.xl, gap: space.md },
  emptyIcon: {
    width: 96,
    height: 96,
    borderRadius: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyTitle: { fontSize: 26, lineHeight: 34, textAlign: 'center' },
  emptyHint: { textAlign: 'center', fontSize: 15, lineHeight: 21 },
  emptyButton: { alignSelf: 'stretch', marginTop: space.sm },
});
