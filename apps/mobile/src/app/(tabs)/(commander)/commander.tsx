import { messages } from '@splash360/i18n';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAvailability, useDeliveryCheck, useRestaurants } from '@/api/hooks';
import type { OrderMode, OrderSetup } from '@/cart/cart';
import { useCart } from '@/cart/CartProvider';
import { Chip } from '@/components/Chip';
import { RestaurantFinder } from '@/components/RestaurantFinder';
import { SetupForm } from '@/components/SetupForm';
import {
  ErrorState,
  Loading,
  PrimaryButton,
  ScreenTitle,
  pageBackground,
  space,
  strongText,
} from '@/components/ui';
import { TAB_BAR_CLEARANCE } from '@/components/layout';
import { useTenant } from '@/tenant/TenantProvider';

const f = messages.finder;
const MODES: readonly OrderMode[] = ['pickup', 'delivery'];

/**
 * « Où veux-tu commander ? » : mode (à emporter, livraison), restaurant (autour de moi, adresse ou
 * ville, ou la liste), puis jour et heure, et la carte.
 */
export default function OrderSetupScreen() {
  const { palette, style } = useTenant();
  const { cart, dispatch } = useCart();
  const insets = useSafeAreaInsets();
  const restaurants = useRestaurants();
  const list = restaurants.data ?? [];
  const restaurantId =
    list.find((r) => r.id === cart.restaurantId)?.id ??
    (list.length === 1 ? (list[0]?.id ?? null) : null);
  const availability = useAvailability(restaurantId);
  const setup = cart.setup;
  // Mode choisi avant le restaurant : appliqué dès qu'un restaurant est choisi.
  const [mode, setMode] = useState<OrderMode>(setup.mode);
  const check = useDeliveryCheck(setup.mode === 'delivery' ? restaurantId : null, setup.address);
  const [planning, setPlanning] = useState(setup.time.kind === 'scheduled');
  // Mode choisi depuis l'accueil (« À emporter » ou « Livraison »).
  const params = useLocalSearchParams<{ mode?: string }>();
  useEffect(() => {
    if (params.mode === 'pickup' || params.mode === 'delivery') {
      setMode(params.mode);
      if (restaurantId) dispatch({ type: 'setup', restaurantId, setup: { mode: params.mode } });
      router.setParams({ mode: undefined });
    }
  }, [params.mode, restaurantId, dispatch]);
  useEffect(() => setMode(setup.mode), [setup.mode]);

  const update = useCallback(
    (patch: Partial<OrderSetup>) => {
      if (restaurantId) dispatch({ type: 'setup', restaurantId, setup: patch });
    },
    [dispatch, restaurantId],
  );

  if (restaurants.isPending) return <Loading />;
  if (restaurants.isError) {
    return (
      <ErrorState
        message={messages.tenant.networkError}
        onRetry={() => void restaurants.refetch()}
      />
    );
  }

  const a = availability.data;
  const timeReady =
    setup.time.kind === 'scheduled' ? true : !planning && a?.asap.available === true;
  const addressReady =
    setup.mode === 'pickup' || (setup.address !== null && check.data?.deliverable === true);
  const ready = Boolean(restaurantId && a && !a.paused && timeReady && addressReady);

  const chooseMode = (m: OrderMode) => {
    setMode(m);
    if (restaurantId) dispatch({ type: 'setup', restaurantId, setup: { mode: m } });
  };

  return (
    <ScrollView
      style={{ backgroundColor: pageBackground(palette) }}
      contentContainerStyle={[
        styles.container,
        { paddingTop: insets.top + space.sm, paddingBottom: TAB_BAR_CLEARANCE + space.xl },
      ]}
      keyboardShouldPersistTaps="handled"
    >
      <ScreenTitle compact>{f.title}</ScreenTitle>

      <View style={styles.modes} accessibilityRole="radiogroup">
        {MODES.map((m) => (
          <View key={m} style={styles.mode}>
            <Chip
              label={messages.setup[m]}
              selected={mode === m}
              disabled={a !== undefined && !a.modes[m]}
              onPress={() => chooseMode(m)}
            />
          </View>
        ))}
      </View>

      <RestaurantFinder
        restaurants={list}
        selectedId={restaurantId}
        onChoose={(id) => dispatch({ type: 'setup', restaurantId: id, setup: { mode } })}
      />

      {restaurantId && availability.isPending ? <Loading /> : null}
      {restaurantId && availability.isError ? (
        <ErrorState
          message={messages.tenant.networkError}
          onRetry={() => void availability.refetch()}
        />
      ) : null}
      {restaurantId && a ? (
        <View style={styles.section}>
          <Text
            style={[styles.subtitle, strongText(style), { color: palette.text }]}
            accessibilityRole="header"
          >
            {f.when}
          </Text>
          {a.paused ? (
            <Text style={[styles.notice, { color: palette.accent }]} accessibilityRole="alert">
              {messages.setup.paused}
            </Text>
          ) : null}
          {!a.paused && !a.asap.available && a.dates.length > 0 ? (
            <Text style={[styles.notice, { color: palette.textMuted }]}>
              {messages.setup.schedulingOnly}
            </Text>
          ) : null}
          <SetupForm
            restaurantId={restaurantId}
            availability={a}
            setup={setup}
            onChange={update}
            planning={planning}
            onPlanningChange={setPlanning}
            showMode={false}
          />
          <PrimaryButton
            label={messages.setup.seeMenu}
            variant="ink"
            disabled={!ready}
            onPress={() => router.push({ pathname: '/r/[restaurantId]', params: { restaurantId } })}
            style={styles.cta}
          />
        </View>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    paddingHorizontal: space.lg,
    gap: space.lg,
    maxWidth: 560,
    width: '100%',
    alignSelf: 'center',
  },
  modes: { flexDirection: 'row', gap: space.sm },
  mode: { flex: 1 },
  section: { gap: space.md },
  subtitle: { fontSize: 20 },
  cta: { marginTop: space.sm },
  notice: { fontSize: 15 },
});
