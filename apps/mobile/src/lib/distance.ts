/** Point géographique (degrés décimaux). */
export interface GeoPoint {
  readonly latitude: number;
  readonly longitude: number;
}

const EARTH_RADIUS_M = 6_371_000;
const rad = (deg: number) => (deg * Math.PI) / 180;

/** Distance à vol d'oiseau en mètres (formule de haversine). */
export function distanceMeters(a: GeoPoint, b: GeoPoint): number {
  const dLat = rad(b.latitude - a.latitude);
  const dLon = rad(b.longitude - a.longitude);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(rad(a.latitude)) * Math.cos(rad(b.latitude)) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** « à 350 m », « à 1,2 km », « à 15 km ». */
export function formatDistance(meters: number): string {
  if (meters < 1000) return `à ${Math.max(10, Math.round(meters / 10) * 10)}\u00a0m`;
  const km = meters / 1000;
  const text =
    km < 10 ? km.toLocaleString('fr-FR', { maximumFractionDigits: 1 }) : String(Math.round(km));
  return `à ${text}\u00a0km`;
}

/**
 * Restaurants triés du plus proche au plus loin de `origin`, avec leur distance ; ceux sans
 * position (ou sans origine) gardent leur ordre, à la fin.
 */
export function sortByDistance<
  R extends { readonly latitude: number | null; readonly longitude: number | null },
>(restaurants: readonly R[], origin: GeoPoint | null): { item: R; meters: number | null }[] {
  const withDistance = restaurants.map((item, index) => ({
    item,
    index,
    meters:
      origin && item.latitude !== null && item.longitude !== null
        ? distanceMeters(origin, { latitude: item.latitude, longitude: item.longitude })
        : null,
  }));
  return withDistance
    .sort((a, b) => {
      if (a.meters === null && b.meters === null) return a.index - b.index;
      if (a.meters === null) return 1;
      if (b.meters === null) return -1;
      return a.meters - b.meters;
    })
    .map(({ item, meters }) => ({ item, meters }));
}
