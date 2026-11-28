import { describe, expect, it } from 'vitest';
import { distanceMeters, formatDistance, sortByDistance } from './distance';

const fontenay = { latitude: 48.8514, longitude: 2.4757 };
const bastille = { latitude: 48.8532, longitude: 2.3692 };

describe('distance aux restaurants', () => {
  it('calcule la distance à vol d’oiseau', () => {
    expect(distanceMeters(fontenay, fontenay)).toBe(0);
    // Fontenay-sous-Bois → Bastille : environ 7,8 km.
    expect(distanceMeters(fontenay, bastille)).toBeGreaterThan(7700);
    expect(distanceMeters(fontenay, bastille)).toBeLessThan(7900);
  });

  it('affiche les mètres puis les kilomètres à la française', () => {
    expect(formatDistance(4)).toBe('à 10 m');
    expect(formatDistance(347)).toBe('à 350 m');
    expect(formatDistance(1234)).toBe('à 1,2 km');
    expect(formatDistance(15_600)).toBe('à 16 km');
  });

  it('trie du plus proche au plus loin, sans position à la fin', () => {
    const r = (id: string, p: { latitude: number; longitude: number } | null) => ({
      id,
      latitude: p?.latitude ?? null,
      longitude: p?.longitude ?? null,
    });
    const list = [r('inconnu', null), r('bastille', bastille), r('fontenay', fontenay)];
    const sorted = sortByDistance(list, { latitude: 48.85, longitude: 2.44 });
    expect(sorted.map((s) => s.item.id)).toEqual(['fontenay', 'bastille', 'inconnu']);
    expect(sorted[2]?.meters).toBeNull();
    expect(sortByDistance(list, null).map((s) => s.item.id)).toEqual([
      'inconnu',
      'bastille',
      'fontenay',
    ]);
  });
});
