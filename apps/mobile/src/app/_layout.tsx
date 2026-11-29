import { Anton_400Regular } from '@expo-google-fonts/anton';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useFonts } from 'expo-font';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { messages } from '@splash360/i18n';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { reloadBrowserForStaleBundle } from '@/lib/stale-bundle';
import { CartProvider } from '@/cart/CartProvider';
import { LoyaltyProvider } from '@/loyalty/LoyaltyProvider';
// Importé au chargement : définit la tâche de zones (TaskManager) en portée globale (lot 22).
import { ProximitySync } from '@/proximity/ProximitySync';
import { DISPLAY_FONT } from '@/components/ui/tokens';
import { StartupLoader } from '@/startup/StartupLoader';
import { TenantProvider, useTenant } from '@/tenant/TenantProvider';

// L'écran de démarrage natif reste affiché jusqu'à l'écran de chargement de l'enseigne (même
// couleur), qui le retire ; en cas d'erreur de l'enseigne, TenantProvider le retire aussi.
void SplashScreen.preventAutoHideAsync().catch(() => undefined);
/** Filet de sécurité : l'écran natif ne reste jamais plus longtemps que ce délai. */
const NATIVE_SPLASH_MAX_MS = 8000;

function ThemedStack() {
  const { palette } = useTenant();
  return (
    <LoyaltyProvider>
      <CartProvider>
        <ProximitySync />
        <View style={styles.root}>
          <Stack
            screenOptions={{
              headerShown: false,
              contentStyle: { backgroundColor: palette.background },
            }}
          >
            <Stack.Screen name="(tabs)" />
          </Stack>
          {/* Une fois par lancement : précharge la carte, le club et les photos de l'accueil. */}
          <StartupLoader />
        </View>
        <StatusBar style={palette.mode === 'dark' ? 'light' : 'dark'} />
      </CartProvider>
    </LoyaltyProvider>
  );
}

export default function RootLayout() {
  const [client] = useState(
    () => new QueryClient({ defaultOptions: { queries: { retry: 2, staleTime: 30_000 } } }),
  );
  // Police d'affichage des titres : on attend son chargement (ou son échec, repli système).
  const [fontsLoaded, fontError] = useFonts({ [DISPLAY_FONT]: Anton_400Regular });
  useEffect(() => {
    const timer = setTimeout(() => SplashScreen.hide(), NATIVE_SPLASH_MAX_MS);
    return () => clearTimeout(timer);
  }, []);
  // Site web : un morceau de l'ancienne version introuvable (publication pendant la visite)
  // recharge la page une fois, au lieu d'un écran blanc.
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const onRejection = (e: PromiseRejectionEvent) => void reloadBrowserForStaleBundle(e.reason);
    const onError = (e: ErrorEvent) => void reloadBrowserForStaleBundle(e.error ?? e.message);
    window.addEventListener('unhandledrejection', onRejection);
    window.addEventListener('error', onError);
    return () => {
      window.removeEventListener('unhandledrejection', onRejection);
      window.removeEventListener('error', onError);
    };
  }, []);
  if (!fontsLoaded && !fontError) return null;
  return (
    <QueryClientProvider client={client}>
      <TenantProvider>
        <ThemedStack />
      </TenantProvider>
    </QueryClientProvider>
  );
}

/**
 * Écran de secours d'Expo Router pour toute l'application : après une publication du site, la
 * page se recharge (nouvelle version) ; sinon, message et « Réessayer ». Hors des fournisseurs
 * (enseigne, thème) : couleurs neutres.
 */
export function ErrorBoundary({ error, retry }: { error: Error; retry: () => Promise<void> }) {
  const reloading = Platform.OS === 'web' && isReloading(error);
  return (
    <View style={styles.crash} accessibilityRole="alert">
      <Text style={styles.crashText}>
        {reloading ? messages.tenant.reloading : messages.tenant.crashed}
      </Text>
      {reloading ? null : (
        <Pressable
          accessibilityRole="button"
          onPress={() => void retry()}
          style={styles.crashButton}
        >
          <Text style={styles.crashButtonText}>{messages.tenant.retry}</Text>
        </Pressable>
      )}
    </View>
  );
}

/** Lance le rechargement une seule fois par erreur affichée. */
const reloadedFor = new WeakSet<Error>();
function isReloading(error: Error): boolean {
  if (reloadedFor.has(error)) return true;
  const started = reloadBrowserForStaleBundle(error);
  if (started) reloadedFor.add(error);
  return started;
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  crash: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 16, padding: 24 },
  crashText: { fontSize: 17, fontWeight: '700', color: '#111111', textAlign: 'center' },
  crashButton: {
    backgroundColor: '#111111',
    borderRadius: 999,
    paddingHorizontal: 24,
    paddingVertical: 12,
  },
  crashButtonText: { color: '#FFFFFF', fontWeight: '800', fontSize: 16 },
});
