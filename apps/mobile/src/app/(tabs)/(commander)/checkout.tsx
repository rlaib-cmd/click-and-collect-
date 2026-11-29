import { customerSchema } from '@splash360/contracts';
import { messages } from '@splash360/i18n';
import * as Crypto from 'expo-crypto';
import { router } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ApiRequestError } from '@/api/client';
import { useAvailability, usePlaceOrder, useRestaurants } from '@/api/hooks';
import { useCart } from '@/cart/CartProvider';
import { CheckoutRewards } from '@/checkout/CheckoutRewards';
import { ContactForm } from '@/checkout/ContactForm';
import { Issues } from '@/checkout/Issues';
import { OrderLines } from '@/checkout/OrderLines';
import { PaymentMethodSection, type PaymentMethod } from '@/checkout/PaymentMethodSection';
import { PromoField } from '@/checkout/PromoField';
import { placeErrorText } from '@/checkout/refusals';
import { checkoutStyles } from '@/checkout/styles';
import { Totals } from '@/checkout/Totals';
import { useCheckoutContact } from '@/checkout/useCheckoutContact';
import { useCheckoutQuote } from '@/checkout/useCheckoutQuote';
import { useLoyalty } from '@/loyalty/LoyaltyProvider';
import { SetupSummary } from '@/components/SetupSummary';
import {
  BackButton,
  ErrorState,
  Loading,
  PrimaryButton,
  Screen,
  displayText,
} from '@/components/ui';
import { firstMissing } from '@/lib/checkout';
import { formatPrice } from '@/lib/format';
import { saveOrder } from '@/orders/storage';
import { TAB_BAR_CLEARANCE } from '@/components/layout';
import { useTenant } from '@/tenant/TenantProvider';

/** Récapitulatif : montants recalculés par le serveur, coordonnées, conditions de vente. */
export default function CheckoutScreen() {
  const { cart, dispatch } = useCart();
  const { palette, config, style: brand } = useTenant();
  const insets = useSafeAreaInsets();
  const loyalty = useLoyalty();
  const { contact, setContact, save: saveContact } = useCheckoutContact(loyalty.member);
  const [marketing, setMarketing] = useState(false);
  const [terms, setTerms] = useState(false);
  // Une clé par tentative : un renvoi après coupure réseau ne crée pas de doublon.
  const [idempotencyKey] = useState(() => Crypto.randomUUID());
  const place = usePlaceOrder();
  const { request, quote, applyPromo, promoNotice, rewardNotice, clearRewardNotice } =
    useCheckoutQuote({
      cart,
      dispatch,
      memberToken: loyalty.memberToken,
      placeError: place.error,
    });
  // Moyen de paiement (ADR 0010) : en ligne par défaut, sur place si le restaurant n'encaisse pas en ligne.
  const availability = useAvailability(cart.restaurantId);
  const [chosenMethod, setChosenMethod] = useState<PaymentMethod | null>(null);
  const restaurants = useRestaurants();
  const restaurantName = restaurants.data?.find((r) => r.id === cart.restaurantId)?.name;

  if (!request || !cart.restaurantId)
    return <ErrorState message={messages.cart.empty} onRetry={() => router.replace('/')} />;
  if (quote.isPending) return <Loading />;
  if (quote.isError) {
    const err = quote.error;
    if (err instanceof ApiRequestError && err.code === 'order_invalid') {
      return <Issues codes={err.issues.map((i) => i.code)} />;
    }
    return (
      <ErrorState message={messages.tenant.networkError} onRetry={() => void quote.refetch()} />
    );
  }

  const q = quote.data;
  const payment = availability.data?.payment ?? { online: true, onSite: false };
  // Commande entièrement offerte : rien à encaisser, le serveur la confirme sans paiement.
  const free = q.totals.totalCents === 0;
  const method = chosenMethod ?? (!payment.online && payment.onSite ? 'on_site' : 'online');
  const methodOk =
    free || (method === 'online' ? payment.online : payment.onSite && loyalty.member !== null);
  const customer = customerSchema.safeParse({ ...contact, marketingConsent: marketing });
  const missing = firstMissing({
    contact,
    terms,
    needsMember: !free && method === 'on_site' && loyalty.member === null,
  });
  const canPay = customer.success && terms && methodOk && !place.isPending;
  const placeError = place.error instanceof ApiRequestError ? place.error : null;

  const submit = () => {
    if (!customer.success || !cart.restaurantId) return;
    saveContact(contact);
    place.mutate(
      {
        ...request,
        restaurantId: cart.restaurantId,
        customer: customer.data,
        idempotencyKey,
        acceptedTerms: true,
        paymentMethod: free ? 'on_site' : method,
      },
      {
        onSuccess: async (order) => {
          await saveOrder(config.tenant.subdomain, {
            orderId: order.orderId,
            number: order.number,
            accessToken: order.accessToken,
            createdAt: new Date().toISOString(),
            cart: JSON.stringify(cart),
            summary: q.lines.map((l) => `${l.quantity} × ${l.name}`).join(', '),
            ...(restaurantName ? { restaurantName } : {}),
            ...(q.loyalty ? { pointsEarned: q.loyalty.pointsEarned } : {}),
          }).catch(() => undefined);
          // Points réservés par le cadeau : le solde affiché doit suivre tout de suite.
          loyalty.refresh();
          router.replace({ pathname: '/order/[orderId]', params: { orderId: order.orderId } });
        },
      },
    );
  };

  return (
    <Screen>
      <ScrollView
        contentContainerStyle={[styles.content, { paddingTop: insets.top + 8 }]}
        keyboardShouldPersistTaps="handled"
      >
        <BackButton />
        <Text
          style={[checkoutStyles.title, displayText(brand), { color: palette.text }]}
          accessibilityRole="header"
        >
          {messages.checkout.title}
        </Text>
        <SetupSummary />
        <OrderLines quote={q} />
        <Totals quote={q} mode={cart.setup.mode} />
        <PromoField applied={q.promoCode} notice={promoNotice} onApply={applyPromo} />
        <CheckoutRewards
          onChange={clearRewardNotice}
          notice={rewardNotice}
          pointsEarned={q.loyalty?.pointsEarned ?? null}
          totalCents={q.totals.totalCents}
        />
        <PaymentMethodSection
          free={free}
          payment={payment}
          method={method}
          isMember={loyalty.member !== null}
          onSelect={setChosenMethod}
        />
        <ContactForm
          contact={contact}
          onChange={setContact}
          marketing={marketing}
          onMarketingChange={setMarketing}
          terms={terms}
          onTermsChange={setTerms}
          error={placeError ? placeErrorText(placeError) : null}
        />
      </ScrollView>
      <View
        style={[styles.footer, { borderColor: palette.border, paddingBottom: TAB_BAR_CLEARANCE }]}
      >
        {missing ? (
          <Text
            style={[styles.missing, { color: palette.textMuted }]}
            accessibilityLiveRegion="polite"
          >
            {messages.checkout.missing[missing]}
          </Text>
        ) : null}
        <PrimaryButton
          label={
            free
              ? messages.pay.placeFree
              : method === 'on_site'
                ? messages.pay.placeOnSite(formatPrice(q.totals.totalCents))
                : messages.checkout.pay(formatPrice(q.totals.totalCents))
          }
          disabled={!canPay}
          onPress={submit}
        />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, gap: 12, paddingBottom: 32 },
  missing: { textAlign: 'center', fontSize: 13, marginBottom: 8 },
  footer: { paddingHorizontal: 16, paddingTop: 12, borderTopWidth: StyleSheet.hairlineWidth },
});
