import type { AdminRestaurant } from '@splash360/contracts';

/** Saisie de la fiche d'un restaurant (lot 27) : tout en texte, comme dans le formulaire. */
export interface RestaurantForm {
  name: string;
  addressLine: string;
  postalCode: string;
  city: string;
  latitude: string;
  longitude: string;
  splash360Id: string;
}

export const EMPTY_RESTAURANT_FORM: RestaurantForm = {
  name: '',
  addressLine: '',
  postalCode: '',
  city: '',
  latitude: '',
  longitude: '',
  splash360Id: '',
};

export function formFromRestaurant(r: AdminRestaurant): RestaurantForm {
  return {
    name: r.name,
    addressLine: r.addressLine,
    postalCode: r.postalCode,
    city: r.city,
    latitude: r.latitude === null ? '' : String(r.latitude),
    longitude: r.longitude === null ? '' : String(r.longitude),
    splash360Id: r.splash360Id,
  };
}

/**
 * Coordonnée saisie à la main : virgule ou point décimal, vide = aucune position. NaN si illisible
 * (le contrat refuse alors la fiche ; les bornes -90/90 et -180/180 sont contrôlées par le contrat).
 */
export function parseCoordinate(text: string): number | null {
  const trimmed = text.trim().replace(',', '.');
  if (trimmed === '') return null;
  return /^-?\d{1,3}(\.\d+)?$/.test(trimmed) ? Number(trimmed) : Number.NaN;
}

/** Corps envoyé à l'API : champs nettoyés ; l'identifiant Splash360 seulement si demandé. */
export function restaurantPayload(form: RestaurantForm, withSplash360Id: boolean) {
  return {
    name: form.name.trim(),
    addressLine: form.addressLine.trim(),
    postalCode: form.postalCode.trim(),
    city: form.city.trim(),
    latitude: parseCoordinate(form.latitude),
    longitude: parseCoordinate(form.longitude),
    ...(withSplash360Id ? { splash360Id: form.splash360Id.trim() } : {}),
  };
}

/** Adresse complète envoyée au géocodeur. */
export const geocodeQuery = (form: RestaurantForm) =>
  [form.addressLine, form.postalCode, form.city]
    .map((s) => s.trim())
    .filter(Boolean)
    .join(' ');

/** Lien de contrôle de la position (OpenStreetMap), ou null sans position lisible. */
export function mapLink(latitude: number | null, longitude: number | null): string | null {
  if (latitude === null || longitude === null) return null;
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return null;
  return `https://www.openstreetmap.org/?mlat=${latitude}&mlon=${longitude}#map=18/${latitude}/${longitude}`;
}
