import AsyncStorage from '@react-native-async-storage/async-storage';
import { messages } from '@splash360/i18n';
import { useQueryClient, type QueryClient } from '@tanstack/react-query';
import { Image } from 'expo-image';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect, useState } from 'react';
import { Animated, Platform, StyleSheet, Text, View } from 'react-native';
import { menuQuery, restaurantsQuery } from '@/api/hooks';
import { cartStorageKey, parseStoredCart, type OrderMode } from '@/cart/cart';
import { CheckerBand } from '@/components/brand';
import { TenantLogo } from '@/components/TenantLogo';
import { strongText } from '@/components/ui/tokens';
import {
  loyaltyMemberQuery,
  loyaltyProgramQuery,
  loyaltyStorageKey,
} from '@/loyalty/LoyaltyProvider';
import { useTenant } from '@/tenant/TenantProvider';
import {
  homeMenuTargets,
  prefetchAll,
  runStartup,
  startupImageUrls,
  uniqueMenuIds,
  type HomeMenuTargets,
  type StartupProgress,
  type StartupStep,
} from './preload';

const s = messages.startup;
const LINES: Record<StartupProgress['step'], string> = {
  menu: s.menu,
  loyalty: s.loyalty,
  photos: s.photos,
  done: s.ready,
};

const readStorage = (key: string) => AsyncStorage.getItem(key).catch(() => null);

/**
 * Étapes du lancement, avec les clés de cache des écrans (ils lisent ensuite le cache) : restaurants
 * et cartes de l'accueil, club (et membre connecté), puis les photos que l'accueil montre d'abord.
 */
function startupSteps(
  client: QueryClient,
  sub: string,
  logoUrl: string | null,
  heroImageUrl: string | null,
): StartupStep[] {
  // Lancés tout de suite, en parallèle de la carte ; les erreurs sont traitées par chaque étape.
  const program = client.ensureQueryData(loyaltyProgramQuery(sub));
  program.catch(() => undefined);
  const stored = Promise.all([
    readStorage(cartStorageKey(sub)),
    readStorage(loyaltyStorageKey(sub)),
  ]);
  let targets: HomeMenuTargets | null = null;
  let mode: OrderMode = 'pickup';

  return [
    {
      id: 'menu',
      weight: 3,
      run: async (report) => {
        const [rawCart] = await stored;
        const cart = parseStoredCart(rawCart);
        mode = cart.setup.mode;
        report(0.1);
        const { restaurants } = await client.ensureQueryData(restaurantsQuery(sub));
        report(0.4);
        const found = homeMenuTargets(restaurants, cart.restaurantId);
        targets = found;
        const results = await Promise.allSettled(
          uniqueMenuIds(found).map((id) => client.ensureQueryData(menuQuery(sub, id, mode))),
        );
        if (results.some((r) => r.status === 'rejected')) throw new Error('carte indisponible');
      },
    },
    {
      id: 'loyalty',
      weight: 1,
      run: async () => {
        const [club, [, memberToken]] = await Promise.all([program, stored]);
        if (club.enabled && memberToken)
          await client.ensureQueryData(loyaltyMemberQuery(sub, memberToken));
      },
    },
    {
      id: 'photos',
      weight: 4,
      run: async (report) => {
        const menu = (id: string | null | undefined) =>
          id ? client.getQueryData(menuQuery(sub, id, mode).queryKey) : undefined;
        const club = client.getQueryData(loyaltyProgramQuery(sub).queryKey);
        const urls = startupImageUrls({
          heroImageUrl,
          logoUrl,
          homeMenu: menu(targets?.home),
          featuredMenu: menu(targets?.featured),
          rewardMenu: menu(targets?.reward),
          rewards: club?.enabled ? club.rewards : [],
        });
        await prefetchAll(
          urls,
          (url) => Image.prefetch(url, { cachePolicy: 'memory-disk' }),
          report,
        );
      },
    },
  ];
}

/**
 * Écran de chargement au lancement (une fois par ouverture de l'application) : posé au-dessus de
 * la navigation, aux couleurs de l'enseigne, avec une barre qui suit les vraies étapes. Il prend le
 * relais de l'écran de démarrage natif et s'efface au plus tard après 5 secondes.
 */
export function StartupLoader() {
  const { config, palette, style } = useTenant();
  const client = useQueryClient();
  const sub = config.tenant.subdomain;
  const logoUrl = config.theme.logoUrl ?? null;
  const heroImageUrl = config.theme.heroImageUrl ?? null;
  const [state, setState] = useState<StartupProgress>({ step: 'menu', progress: 0 });
  const [visible, setVisible] = useState(true);
  const [opacity] = useState(() => new Animated.Value(1));
  const [fill] = useState(() => new Animated.Value(0));

  // Même couleur que l'écran natif : on le retire dès que celui-ci est affiché, sans blanc entre.
  useEffect(() => {
    SplashScreen.hide();
  }, []);

  useEffect(() => {
    let active = true;
    void runStartup({
      steps: startupSteps(client, sub, logoUrl, heroImageUrl),
      onProgress: (p) => {
        if (active) setState(p);
      },
    }).then(() => {
      if (!active) return;
      Animated.timing(opacity, {
        toValue: 0,
        duration: 200,
        useNativeDriver: Platform.OS !== 'web',
      }).start(() => setVisible(false));
    });
    return () => {
      active = false;
    };
  }, [client, sub, logoUrl, heroImageUrl, opacity]);

  useEffect(() => {
    Animated.timing(fill, {
      toValue: state.progress,
      duration: 250,
      useNativeDriver: false,
    }).start();
  }, [fill, state.progress]);

  if (!visible) return null;
  const percent = Math.round(state.progress * 100);
  return (
    <Animated.View
      style={[StyleSheet.absoluteFill, styles.root, { backgroundColor: palette.primary, opacity }]}
      accessibilityRole="progressbar"
      accessibilityLabel={s.label}
      accessibilityValue={{ min: 0, max: 100, now: percent }}
    >
      <View style={styles.center}>
        {logoUrl ? <TenantLogo size={64} wide /> : <TenantLogo size={112} />}
        <View style={styles.track}>
          <View
            style={[
              StyleSheet.absoluteFill,
              styles.trackBack,
              { backgroundColor: palette.onPrimary },
            ]}
          />
          <Animated.View
            style={[
              styles.fill,
              {
                backgroundColor: palette.onPrimary,
                width: fill.interpolate({ inputRange: [0, 1], outputRange: ['0%', '100%'] }),
              },
            ]}
          />
        </View>
        <Text style={[styles.line, strongText(style), { color: palette.onPrimary }]}>
          {LINES[state.step]}
        </Text>
      </View>
      <View style={styles.band}>
        <CheckerBand />
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  root: { zIndex: 1000, elevation: 1000 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 28, padding: 32 },
  track: { width: 220, height: 8, borderRadius: 4, overflow: 'hidden' },
  trackBack: { opacity: 0.18 },
  fill: { height: '100%', borderRadius: 4 },
  line: { fontSize: 16, textAlign: 'center' },
  band: { position: 'absolute', left: 0, right: 0, bottom: 0 },
});
