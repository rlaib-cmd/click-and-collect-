import * as Location from 'expo-location';
import type { GeoPoint } from '@/lib/distance';

export type LocateResult =
  | { readonly ok: true; readonly point: GeoPoint }
  | { readonly ok: false; readonly reason: 'denied' | 'unavailable' };

const TIMEOUT_MS = 12_000;

/**
 * Position actuelle pour « Autour de moi » : l'autorisation n'est demandée qu'au geste du client
 * (premier plan seulement). Sur le web, expo-location passe par la géolocalisation du navigateur.
 */
export async function locateMe(): Promise<LocateResult> {
  try {
    const permission = await Location.requestForegroundPermissionsAsync();
    if (permission.status !== 'granted') return { ok: false, reason: 'denied' };
    const position = await Promise.race([
      Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), TIMEOUT_MS)),
    ]);
    if (!position) return { ok: false, reason: 'unavailable' };
    return {
      ok: true,
      point: { latitude: position.coords.latitude, longitude: position.coords.longitude },
    };
  } catch {
    return { ok: false, reason: 'unavailable' };
  }
}
