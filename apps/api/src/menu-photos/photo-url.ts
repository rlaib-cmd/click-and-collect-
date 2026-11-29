import type { MenuDto } from '@splash360/contracts';
import { createHash } from 'node:crypto';
import type { LogoFormat } from '../admin/logo';

/**
 * Photos de la carte allégées (ADR 0034) : règles pures (sources acceptées, chemin de la copie,
 * adresse transformée, interrupteur).
 */

/** Bucket public de Supabase Storage qui reçoit les copies. */
export const MENU_PHOTO_BUCKET = 'menu-photos';
/**
 * Une seule largeur (une seule transformation facturée par photo) : 480 px couvre une vignette
 * de ~240 pt en 2x ; les photos Splash360 font 360 px, une largeur plus grande n'apporterait rien.
 */
export const MENU_PHOTO_WIDTH = 480;
export const MENU_PHOTO_QUALITY = 70;
/** Taille maximale d'une photo source copiée (au-delà : laissée à son adresse d'origine). */
export const MAX_MENU_PHOTO_BYTES = 5 * 1024 * 1024;

/**
 * Sources copiées : seulement les médias Splash360 (bucket `youtill-medias-storage` de Google
 * Cloud Storage), en HTTPS, port par défaut, sans identifiants dans l'adresse. Les deux formes
 * d'adresse de Google sont admises (`/download/storage/v1/b/<bucket>/o/…` et `/<bucket>/…`).
 * Tout le reste (photos de démonstration, autres hôtes) garde son adresse d'origine.
 */
const ALLOWED_SOURCES: readonly { host: string; prefixes: readonly string[] }[] = [
  {
    host: 'storage.googleapis.com',
    prefixes: [
      '/download/storage/v1/b/youtill-medias-storage/o/',
      '/storage/v1/b/youtill-medias-storage/o/',
      '/youtill-medias-storage/',
    ],
  },
];

export function isMirrorableSource(raw: string): boolean {
  if (raw.length > 2048) return false;
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return false;
  }
  if (url.protocol !== 'https:' || url.port !== '' || url.username || url.password) return false;
  // Le chemin est déjà normalisé par `URL` (« .. » résolus) : le préfixe ne peut être contourné.
  return ALLOWED_SOURCES.some(
    (s) =>
      url.hostname === s.host &&
      s.prefixes.some((p) => url.pathname.startsWith(p) && url.pathname.length > p.length),
  );
}

/** Empreinte stable de l'adresse source (SHA-256, hexadécimal) : une même photo, une seule copie. */
export function sourceUrlHash(url: string): string {
  return createHash('sha256').update(url).digest('hex');
}

/** Chemin dans le bucket : empreinte de l'adresse et extension du format réel. */
export function objectPathFor(hash: string, format: LogoFormat): string {
  return `${hash}.${format === 'jpeg' ? 'jpg' : format}`;
}

/**
 * Adresse transformée (WebP automatique si le client l'accepte, cache CDN de Supabase) :
 * `/storage/v1/render/image/public/<bucket>/<chemin>?width=480&quality=70&resize=contain`.
 */
export function renderUrl(supabaseUrl: string, objectPath: string): string {
  const base = supabaseUrl.replace(/\/+$/, '');
  return (
    `${base}/storage/v1/render/image/public/${MENU_PHOTO_BUCKET}/${objectPath}` +
    `?width=${MENU_PHOTO_WIDTH}&quality=${MENU_PHOTO_QUALITY}&resize=contain`
  );
}

/**
 * Interrupteur `MENU_PHOTO_MIRROR` : '0' coupe tout, '1' force (si l'URL du projet et la clé de
 * service sont là) ; absent, actif seulement en recette et en production.
 */
export function menuPhotoMirrorEnabled(input: {
  readonly flag: string | undefined;
  readonly appEnv: string;
  readonly supabaseUrl: string | undefined;
  readonly serviceKey: string | undefined;
}): boolean {
  if (!input.supabaseUrl || !input.serviceKey) return false;
  if (input.flag === '0') return false;
  if (input.flag === '1') return true;
  return input.appEnv === 'production' || input.appEnv === 'recette';
}

/** Remplace l'adresse de chaque photo de la carte (même contrat, autre adresse). */
export function rewriteMenuImages(
  dto: MenuDto,
  resolve: (imageUrl: string) => string | null,
): MenuDto {
  return {
    ...dto,
    categories: dto.categories.map((cat) => ({
      ...cat,
      products: cat.products.map((p) =>
        p.imageUrl ? { ...p, imageUrl: resolve(p.imageUrl) ?? p.imageUrl } : p,
      ),
    })),
  };
}
