import { Anton_400Regular } from '@expo-google-fonts/anton';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useFonts } from 'expo-font';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useState } from 'react';
import { CartProvider } from '@/cart/CartProvider';
import { LoyaltyProvider } from '@/loyalty/LoyaltyProvider';
// Importé au chargement : définit la tâche de zones (TaskManager) en portée globale (lot 22).
import { ProximitySync } from '@/proximity/ProximitySync';
import { DISPLAY_FONT } from '@/components/ui/tokens';
import { TenantProvider, useTenant } from '@/tenant/TenantProvider';

function ThemedStack() {
  const { palette } = useTenant();
  return (
    <LoyaltyProvider>
      <CartProvider>
        <ProximitySync />
        <Stack
          screenOptions={{
            headerShown: false,
            contentStyle: { backgroundColor: palette.background },
          }}
        >
          <Stack.Screen name="(tabs)" />
        </Stack>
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
  if (!fontsLoaded && !fontError) return null;
  return (
    <QueryClientProvider client={client}>
      <TenantProvider>
        <ThemedStack />
      </TenantProvider>
    </QueryClientProvider>
  );
}
