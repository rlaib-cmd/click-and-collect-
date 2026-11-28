import { restaurantCreateSchema, restaurantUpdateSchema } from '@splash360/contracts';
import { describe, expect, it } from 'vitest';
import {
  EMPTY_RESTAURANT_FORM,
  geocodeQuery,
  mapLink,
  parseCoordinate,
  restaurantPayload,
} from './restaurant-form';

describe('fiche restaurant du back-office (lot 27)', () => {
  it('lit une coordonnée avec virgule ou point, vide = aucune position', () => {
    expect(parseCoordinate(' 48,8553 ')).toBe(48.8553);
    expect(parseCoordinate('-2.3747')).toBe(-2.3747);
    expect(parseCoordinate('')).toBeNull();
    expect(parseCoordinate('48°51')).toBeNaN();
  });

  it('refuse une position hors bornes ou incomplète, accepte aucune position', () => {
    const base = {
      ...EMPTY_RESTAURANT_FORM,
      name: 'Bella',
      addressLine: '1 rue de Paris',
      postalCode: '75001',
      city: 'Paris',
      splash360Id: 'S360-1',
    };
    expect(restaurantCreateSchema.safeParse(restaurantPayload(base, true)).success).toBe(true);
    const ok = { ...base, latitude: '48,85', longitude: '2,35' };
    expect(restaurantCreateSchema.safeParse(restaurantPayload(ok, true)).success).toBe(true);
    for (const bad of [
      { ...base, latitude: '91', longitude: '2' },
      { ...base, latitude: '48', longitude: '181' },
      { ...base, latitude: '48', longitude: '' },
      { ...base, latitude: 'abc', longitude: '2' },
    ])
      expect(restaurantCreateSchema.safeParse(restaurantPayload(bad, true)).success).toBe(false);
  });

  it('n’envoie l’identifiant Splash360 que pour Splash360', () => {
    const payload = restaurantPayload({ ...EMPTY_RESTAURANT_FORM, splash360Id: 'X' }, false);
    expect('splash360Id' in payload).toBe(false);
    expect(restaurantUpdateSchema.safeParse({ latitude: 48 }).success).toBe(false);
    expect(restaurantUpdateSchema.safeParse({}).success).toBe(false);
    expect(restaurantUpdateSchema.safeParse({ latitude: 48, longitude: 2 }).success).toBe(true);
  });

  it('géocode l’adresse complète et propose un lien de contrôle', () => {
    expect(
      geocodeQuery({
        ...EMPTY_RESTAURANT_FORM,
        addressLine: ' 8 bd Richard-Lenoir ',
        postalCode: '75011',
        city: 'Paris',
      }),
    ).toBe('8 bd Richard-Lenoir 75011 Paris');
    expect(mapLink(48.1, 2.2)).toContain('mlat=48.1&mlon=2.2');
    expect(mapLink(null, 2)).toBeNull();
  });
});
