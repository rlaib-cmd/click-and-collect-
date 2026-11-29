import type { OrderTracking, PaymentSession } from '@splash360/contracts';
import { messages } from '@splash360/i18n';
import QRCode from 'react-native-qrcode-svg';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ApiRequestError } from '@/api/client';
import {
  useAvailability,
  useOrderTracking,
  usePaymentSession,
  usePosReadiness,
  useRegisterPushToken,
} from '@/api/hooks';
import { useCart } from '@/cart/CartProvider';
import { OrderTicket } from '@/components/OrderTicket';
import { OrderTimeline } from '@/components/OrderTimeline';
import {
  Card,
  ErrorState,
  Loading,
  PrimaryButton,
  ScreenTitle,
  pageBackground,
  space,
  strongText,
} from '@/components/ui';
import { Icon } from '@/components/icons';
import { formatTime } from '@/lib/dates';
import { formatPrice } from '@/lib/format';
import { findSavedOrder, type SavedOrder } from '@/orders/storage';
import { PaymentForm } from '@/payments/PaymentForm';
import { SavedCardPay } from '@/payments/SavedCardPay';
import { titleStyle } from '@/components/brand';
import { TAB_BAR_CLEARANCE } from '@/components/layout';
import { useTenant } from '@/tenant/TenantProvider';

/** Paiement puis suivi de la commande (sections 4 et 5). */
export default function OrderScreen() {
  const { orderId, from } = useLocalSearchParams<{ orderId: string; from?: string }>();
  const { config, palette, style: brand } = useTenant();
  const { cart, dispatch } = useCart();
  const insets = useSafeAreaInsets();
  const [token, setToken] = useState<string | null | undefined>(undefined);
  const [saved, setSaved] = useState<SavedOrder | null>(null);
  const tracking = useOrderTracking(orderId, token ?? null);
  const availability = useAvailability(cart.restaurantId);
  const tz = availability.data?.timezone ?? 'Europe/Paris';
  const active =
    tracking.data !== undefined &&
    !['completed', 'cancelled', 'refunded'].includes(tracking.data.status);
  useRegisterPushToken(orderId, token ?? null, active);

  useEffect(() => {
    void findSavedOrder(config.tenant.subdomain, orderId).then((o) => {
      setSaved(o);
      setToken(o?.accessToken ?? null);
    });
  }, [config.tenant.subdomain, orderId]);

  // La commande vient d'être passée : le panier peut être vidé (pas depuis l'historique).
  useEffect(() => {
    if (tracking.data && from !== 'history') dispatch({ type: 'clear' });
  }, [tracking.data, dispatch, from]);

  if (token === null)
    return <ErrorState message={messages.order.notFound} onRetry={() => router.replace('/')} />;
  if (tracking.isError)
    return (
      <ErrorState message={messages.tenant.networkError} onRetry={() => void tracking.refetch()} />
    );
  const order = tracking.data;
  if (token === undefined || !order) return <Loading />;
  const payable = order.status === 'pending_payment' || order.status === 'payment_failed';
  const points = saved?.pointsEarned ?? 0;
  // Envoyée au restaurant (payée ou à payer sur place) : la frise du suivi a un sens.
  const sent =
    order.history.some((h) => h.status === 'paid' || h.status === 'confirmed') ||
    !['pending_payment', 'payment_failed', 'cancelled', 'refunded'].includes(order.status);

  return (
    <View style={[styles.screen, { backgroundColor: pageBackground(palette) }]}>
      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingTop: insets.top + 4, paddingBottom: TAB_BAR_CLEARANCE + 24 },
        ]}
      >
        <ScreenTitle compact>{messages.orders.current}</ScreenTitle>
        <OrderTicket order={order} restaurantName={saved?.restaurantName} />
        {sent ? <OrderTimeline order={order} timeZone={tz} /> : null}
        {!payable && order.status !== 'cancelled' ? (
          <Text style={[styles.eta, { color: palette.textMuted }]}>
            {order.scheduled
              ? messages.order.scheduledFor(formatTime(order.estimatedAt, tz))
              : messages.order.estimated(formatTime(order.estimatedAt, tz))}
          </Text>
        ) : null}

        {!payable &&
        !['completed', 'cancelled', 'refunded'].includes(order.status) &&
        order.pickupCode ? (
          <PickupCard order={order} />
        ) : null}

        {payable ? (
          <PaymentSection
            orderId={order.orderId}
            token={token}
            order={order}
            merchantName={config.tenant.name}
          />
        ) : null}
        {order.status === 'cancelled' && !sent ? (
          <Text style={{ color: palette.textMuted, textAlign: 'center' }}>
            {messages.order.cancelledHelp}
          </Text>
        ) : null}

        {points > 0 && !['cancelled', 'refunded'].includes(order.status) ? (
          <Card style={styles.pointsCard}>
            <Icon name="star" color={palette.text} size={26} />
            <Text style={[styles.points, strongText(brand), { color: palette.text }]}>
              {messages.orders.pointsEarned(points)}
            </Text>
          </Card>
        ) : null}

        <Card style={styles.summary}>
          <View style={styles.summaryHead}>
            <Icon name="receipt" color={palette.text} size={22} />
            <Text style={[styles.summaryTitle, strongText(brand), { color: palette.text }]}>
              {messages.orders.details}
            </Text>
          </View>
          {order.lines.map((l, i) => (
            <View key={i} style={styles.line}>
              <Text style={{ color: palette.text, flex: 1 }}>
                {l.quantity} × {l.name}
                {l.options.length > 0 ? (
                  <Text style={{ color: palette.textMuted }}>{` · ${l.options.join(', ')}`}</Text>
                ) : null}
              </Text>
              <View style={styles.price}>
                <Text style={{ color: palette.text }}>
                  {giftCount(l) >= l.quantity ? messages.gift.offered : formatPrice(l.totalCents)}
                </Text>
                {giftCount(l) > 0 ? (
                  <Text style={{ color: palette.loyalty, fontWeight: '800', fontSize: 13 }}>
                    {messages.gift.offeredUnits(giftCount(l), l.quantity)}
                  </Text>
                ) : null}
              </View>
            </View>
          ))}
          {order.totals.discountCents > 0 ? (
            <View style={styles.line}>
              <Text style={{ color: palette.text, flex: 1 }}>{messages.loyalty.discount}</Text>
              <Text style={{ color: palette.text }}>
                {`− ${formatPrice(order.totals.discountCents)}`}
              </Text>
            </View>
          ) : null}
          {order.totals.catalogDiscountCents > 0 ? (
            <View style={styles.line}>
              <Text style={{ color: palette.text, flex: 1 }}>{messages.promo.catalogTotal}</Text>
              <Text style={{ color: palette.text }}>
                {`− ${formatPrice(order.totals.catalogDiscountCents)}`}
              </Text>
            </View>
          ) : null}
          {order.totals.catalogFeeCents > 0 ? (
            <View style={styles.line}>
              <Text style={{ color: palette.text, flex: 1 }}>{messages.promo.catalogFees}</Text>
              <Text style={{ color: palette.text }}>
                {formatPrice(order.totals.catalogFeeCents)}
              </Text>
            </View>
          ) : null}
          {order.totals.promoDiscountCents > 0 ? (
            <View style={styles.line}>
              <Text style={{ color: palette.text, flex: 1 }}>{messages.promo.title}</Text>
              <Text style={{ color: palette.text }}>
                {`− ${formatPrice(order.totals.promoDiscountCents)}`}
              </Text>
            </View>
          ) : null}
          <View style={[styles.line, styles.totalLine, { borderColor: palette.border }]}>
            <Text style={[styles.total, strongText(brand), { color: palette.text }]}>
              {messages.checkout.total}
            </Text>
            <Text style={[styles.total, strongText(brand), { color: palette.text }]}>
              {formatPrice(order.totals.totalCents)}
            </Text>
          </View>
        </Card>

        {!payable ? (
          <PrimaryButton
            label={messages.order.backHome}
            variant="ink"
            onPress={() => router.replace('/')}
          />
        ) : null}
      </ScrollView>
    </View>
  );
}

function PaymentSection({
  orderId,
  token,
  order,
  merchantName,
}: {
  orderId: string;
  token: string;
  order: OrderTracking;
  merchantName: string;
}) {
  const { palette } = useTenant();
  // La caisse doit d'abord accepter la commande : pas de paiement avant (ADR 0018).
  const readiness = usePosReadiness(orderId, token, true);
  const ready = readiness.data?.state === 'ready';
  const session = usePaymentSession(orderId, token);
  const [confirmed, setConfirmed] = useState(false);
  const { mutate } = session;

  useEffect(() => {
    if (ready) mutate();
  }, [ready, mutate]);

  // Erreur réseau ou serveur : on arrête d'interroger, le client relance lui-même.
  if (readiness.isError)
    return (
      <View style={styles.payment}>
        <Text style={{ color: palette.accent, textAlign: 'center' }} accessibilityRole="alert">
          {messages.tenant.networkError}
        </Text>
        <PrimaryButton label={messages.app.retry} onPress={() => void readiness.refetch()} />
      </View>
    );
  if (readiness.data?.state === 'unavailable')
    return (
      <View style={styles.payment}>
        <Text style={{ color: palette.accent, textAlign: 'center' }} accessibilityRole="alert">
          {messages.payment.posUnavailable}
        </Text>
        <PrimaryButton label={messages.payment.backToMenu} onPress={() => router.replace('/')} />
      </View>
    );
  if (!ready)
    return (
      <View style={styles.payment} accessibilityLiveRegion="polite">
        <ActivityIndicator color={palette.primary} />
        <Text
          style={{ color: palette.text, textAlign: 'center', fontWeight: '700' }}
          accessibilityRole="text"
        >
          {messages.payment.posWaiting}
        </Text>
        <Text style={{ color: palette.textMuted, textAlign: 'center', fontSize: 13 }}>
          {messages.payment.posWaitingHint}
        </Text>
      </View>
    );
  if (confirmed)
    return (
      <Text style={{ color: palette.textMuted, textAlign: 'center' }}>
        {messages.order.waitingConfirmation}
      </Text>
    );
  if (session.isError) {
    const unavailable =
      session.error instanceof ApiRequestError && session.error.code === 'payments_unavailable';
    return (
      <View style={styles.payment}>
        <Text style={{ color: palette.accent, textAlign: 'center' }} accessibilityRole="alert">
          {unavailable ? messages.payment.unavailable : messages.tenant.networkError}
        </Text>
        {!unavailable ? (
          <PrimaryButton label={messages.app.retry} onPress={() => mutate()} />
        ) : null}
      </View>
    );
  }
  if (!session.data) return <Loading />;
  const data: PaymentSession = session.data;
  return (
    <View style={styles.payment}>
      {order.status === 'payment_failed' ? (
        <Text style={{ color: palette.accent }} accessibilityRole="alert">
          {messages.payment.failed}
        </Text>
      ) : null}
      <SavedCardPay orderId={orderId} orderToken={token} onConfirmed={() => setConfirmed(true)} />
      <PaymentForm
        session={data}
        merchantName={merchantName}
        onConfirmed={() => setConfirmed(true)}
      />
      <Text style={{ color: palette.textMuted, fontSize: 13, textAlign: 'center' }}>
        {messages.payment.secure}
      </Text>
    </View>
  );
}

/** QR code à présenter au comptoir ; montant à régler pour une commande à payer sur place. */
function PickupCard({ order }: { order: OrderTracking }) {
  const { palette, style: brand } = useTenant();
  return (
    <Card style={styles.pickup}>
      <Text style={[styles.pickupTitle, titleStyle(brand), { color: palette.text }]}>
        {messages.pay.qrTitle}
      </Text>
      <View
        style={styles.qrBox}
        accessible
        accessibilityLabel={messages.pay.code(order.pickupCode)}
      >
        <QRCode value={order.pickupCode} size={200} backgroundColor="#FFFFFF" color="#000000" />
      </View>
      <Text style={{ color: palette.text, fontWeight: '700' }} selectable>
        {order.pickupCode}
      </Text>
      {order.paymentMethod === 'on_site' ? (
        <Text style={[styles.toPay, titleStyle(brand), { color: palette.text }]}>
          {messages.pay.toPayOnSite(formatPrice(order.totals.totalCents))}
        </Text>
      ) : null}
      <Text style={{ color: palette.textMuted, textAlign: 'center' }}>{messages.pay.qrHint}</Text>
    </Card>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  pickup: { alignItems: 'center', gap: 10, padding: 20 },
  eta: { textAlign: 'center', fontSize: 15 },
  pointsCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.lg,
    paddingHorizontal: space.lg,
    minHeight: 64,
  },
  points: { fontSize: 20, lineHeight: 26 },
  summaryHead: { flexDirection: 'row', alignItems: 'center', gap: space.sm, marginBottom: 4 },
  summaryTitle: { fontSize: 17, lineHeight: 22 },
  totalLine: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: space.sm, marginTop: 4 },
  price: { alignItems: 'flex-end', gap: 2 },
  pickupTitle: { fontSize: 22 },
  qrBox: { backgroundColor: '#FFFFFF', padding: 12, borderRadius: 14 },
  toPay: { fontSize: 20, fontWeight: '900' },
  content: {
    padding: space.lg,
    gap: space.lg,
    maxWidth: 520,
    width: '100%',
    alignSelf: 'center',
  },
  payment: { gap: 12, marginTop: 8 },
  steps: { padding: space.lg },
  stepsInner: { gap: 10 },
  step: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 28 },
  dot: { width: 14, height: 14, borderRadius: 7 },
  summary: { padding: space.lg, gap: 8 },
  line: { flexDirection: 'row', justifyContent: 'space-between', gap: 12 },
  total: { fontSize: 18, lineHeight: 24 },
});

/** Articles offerts de la ligne ; un ancien serveur ne donne que `gift` (un article). */
function giftCount(line: { readonly gift: boolean; readonly giftUnits?: number }): number {
  return line.giftUnits || (line.gift ? 1 : 0);
}
