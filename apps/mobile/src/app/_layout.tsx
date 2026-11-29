import { Anton_400Regular } from '@expo-google-fonts/anton';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useFonts } from 'expo-font';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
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
  if (!fontsLoaded && !fontError) return null;
  return (
    <QueryClientProvider client={client}>
      <TenantProvider>
        <ThemedStack />
      </TenantProvider>
    </QueryClientProvider>
  );
}

const styles = StyleSheet.create({ root: { flex: 1 } });
