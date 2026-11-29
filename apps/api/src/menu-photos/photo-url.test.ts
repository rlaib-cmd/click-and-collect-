import type { MenuDto } from '@splash360/contracts';
import { describe, expect, it } from 'vitest';
import {
  isMirrorableSource,
  menuPhotoMirrorEnabled,
  objectPathFor,
  renderUrl,
  rewriteMenuImages,
  sourceUrlHash,
} from './photo-url';

const SPLASH =
  'https://storage.googleapis.com/download/storage/v1/b/youtill-medias-storage/o/organizations%2Fabc-2026-11-25-152956357.png?generation=1795620596497683&alt=media';

describe('sources de photos copiées (ADR 0034)', () => {
  it('accepte les médias Splash360 sur Google Cloud Storage, sous les deux formes d’adresse', () => {
    expect(isMirrorableSource(SPLASH)).toBe(true);
    expect(
      isMirrorableSource(
        'https://storage.googleapis.com/youtill-medias-storage/organizations/a.png',
      ),
    ).toBe(true);
  });

  it('refuse les autres buckets, hôtes, protocoles, ports et adresses piégées', () => {
    for (const url of [
      'https://storage.googleapis.com/bills-burger/menu/a.png',
      'https://storage.googleapis.com/download/storage/v1/b/autre-bucket/o/a.png',
      'https://storage.googleapis.com/youtill-medias-storage/',
      'https://storage.googleapis.com/youtill-medias-storage/../autre/a.png',
      'https://storage.googleapis.com/youtill-medias-storage/%2e%2e/autre/a.png',
      'https://storage.googleapis.com.evil.test/youtill-medias-storage/a.png',
      'https://evil.test/youtill-medias-storage/a.png',
      'http://storage.googleapis.com/youtill-medias-storage/a.png',
      'https://storage.googleapis.com:8443/youtill-medias-storage/a.png',
      'https://u:p@storage.googleapis.com/youtill-medias-storage/a.png',
      'https://bills-burger.fr/img/menu/a.png',
      'pas une adresse',
      `https://storage.googleapis.com/youtill-medias-storage/${'a'.repeat(2100)}.png`,
    ]) {
      expect(isMirrorableSource(url), url).toBe(false);
    }
  });
});

describe('chemin et adresse transformée', () => {
  it('empreinte SHA-256 stable de l’adresse, extension du format réel', () => {
    const hash = sourceUrlHash(SPLASH);
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    expect(sourceUrlHash(SPLASH)).toBe(hash);
    expect(sourceUrlHash(`${SPLASH}x`)).not.toBe(hash);
    expect(objectPathFor(hash, 'png')).toBe(`${hash}.png`);
    expect(objectPathFor(hash, 'jpeg')).toBe(`${hash}.jpg`);
    expect(objectPathFor(hash, 'webp')).toBe(`${hash}.webp`);
  });

  it('une seule largeur (480), qualité 70, contain, bucket menu-photos', () => {
    expect(renderUrl('https://ref.supabase.co/', 'abc.png')).toBe(
      'https://ref.supabase.co/storage/v1/render/image/public/menu-photos/abc.png?width=480&quality=70&resize=contain',
    );
  });
});

describe('interrupteur MENU_PHOTO_MIRROR', () => {
  const base = { supabaseUrl: 'https://ref.supabase.co', serviceKey: 'cle-de-service-de-test' };
  it('actif par défaut en recette et production, coupé en développement', () => {
    expect(menuPhotoMirrorEnabled({ ...base, flag: undefined, appEnv: 'production' })).toBe(true);
    expect(menuPhotoMirrorEnabled({ ...base, flag: undefined, appEnv: 'recette' })).toBe(true);
    expect(menuPhotoMirrorEnabled({ ...base, flag: undefined, appEnv: 'development' })).toBe(false);
  });
  it('0 coupe partout, 1 force, jamais sans URL ni clé de service', () => {
    expect(menuPhotoMirrorEnabled({ ...base, flag: '0', appEnv: 'production' })).toBe(false);
    expect(menuPhotoMirrorEnabled({ ...base, flag: '1', appEnv: 'development' })).toBe(true);
    expect(
      menuPhotoMirrorEnabled({ ...base, serviceKey: undefined, flag: '1', appEnv: 'production' }),
    ).toBe(false);
    expect(
      menuPhotoMirrorEnabled({ ...base, supabaseUrl: undefined, flag: '1', appEnv: 'production' }),
    ).toBe(false);
  });
});

describe('réécriture de la carte', () => {
  it('ne change que les adresses de photo résolues, le reste à l’identique', () => {
    const product = {
      id: 'p',
      name: 'P',
      description: null,
      priceCents: 100,
      imageUrl: 'https://a.test/1.png',
      available: true,
      allergens: [],
      optionGroups: [],
      featured: false,
      promo: null,
    };
    const dto: MenuDto = {
      restaurantId: '10000000-0000-4000-8000-000000000001',
      stale: false,
      fetchedAt: '2026-11-29T10:00:00.000Z',
      categories: [
        {
          id: 'c',
          name: 'C',
          products: [
            product,
            { ...product, id: 'q', imageUrl: 'https://a.test/2.png' },
            { ...product, id: 'r', imageUrl: null },
          ],
        },
      ],
    };
    const out = rewriteMenuImages(dto, (u) => (u.endsWith('1.png') ? 'https://cdn.test/1' : null));
    expect(out.categories[0]?.products.map((p) => p.imageUrl)).toEqual([
      'https://cdn.test/1',
      'https://a.test/2.png',
      null,
    ]);
    expect(out.categories[0]?.products[0]).toEqual({ ...product, imageUrl: 'https://cdn.test/1' });
  });
});
