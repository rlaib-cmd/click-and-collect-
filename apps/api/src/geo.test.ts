import { describe, expect, it } from 'vitest';
import { createBanGeoProvider } from './geo';

const BAN = 'https://api-adresse.data.gouv.fr/search/';

function fakeFetch(body: unknown, status = 200) {
  const urls: URL[] = [];
  const impl = ((input: URL | Request | string) => {
    urls.push(new URL(input instanceof Request ? input.url : input.toString()));
    return Promise.resolve(new Response(JSON.stringify(body), { status }));
  }) as typeof fetch;
  return { impl, urls };
}

const feature = (label: string, postcode: string | undefined, coords?: [number, number]) => ({
  geometry: coords ? { coordinates: coords } : undefined,
  properties: { label, postcode, city: 'Fontenay-sous-Bois' },
});

describe('géocodeur de la Base Adresse Nationale', () => {
  it('cherche un numéro et une rue par défaut (adresse de livraison)', async () => {
    const { impl, urls } = fakeFetch({ features: [] });
    await createBanGeoProvider(BAN, impl).search('46 rue de la Renardière');
    expect(urls[0]?.searchParams.get('q')).toBe('46 rue de la Renardière');
    expect(urls[0]?.searchParams.get('limit')).toBe('5');
    expect(urls[0]?.searchParams.get('type')).toBe('housenumber');
  });

  it('accepte une rue ou une ville pour trouver le restaurant le plus proche', async () => {
    const { impl, urls } = fakeFetch({
      features: [feature('Fontenay-sous-Bois', '94120', [2.4757, 48.8514])],
    });
    const results = await createBanGeoProvider(BAN, impl).search('Fontenay', 'place');
    expect(urls[0]?.searchParams.has('type')).toBe(false);
    expect(results).toEqual([
      {
        label: 'Fontenay-sous-Bois',
        postalCode: '94120',
        city: 'Fontenay-sous-Bois',
        latitude: 48.8514,
        longitude: 2.4757,
      },
    ]);
  });

  it('écarte les résultats sans code postal et garde ceux sans coordonnées', async () => {
    const { impl } = fakeFetch({
      features: [feature('Sans code', undefined), feature('Sans position', '94120')],
    });
    const results = await createBanGeoProvider(BAN, impl).search('rue', 'place');
    expect(results.map((r) => [r.label, r.latitude])).toEqual([['Sans position', null]]);
  });

  it('signale une erreur du géocodeur', async () => {
    const { impl } = fakeFetch({}, 503);
    await expect(createBanGeoProvider(BAN, impl).search('Paris', 'place')).rejects.toThrow(
      'HTTP 503',
    );
  });
});
