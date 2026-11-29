import { describe, expect, it } from 'vitest';
import { isStaleBundleError, reloadForStaleBundle, STALE_RELOAD_KEY } from './stale-bundle';

const missing = new Error(
  'Loading module /_expo/static/js/web/avantages-31c39.js failed.\n(error: https://x/_expo/static/js/web/avantages-31c39.js)',
);

function memory() {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
  };
}

describe('version du site disparue après une publication', () => {
  it('reconnaît un morceau de l’application introuvable, pas les autres erreurs', () => {
    expect(isStaleBundleError(missing)).toBe(true);
    expect(isStaleBundleError(new Error('Failed to load split bundle from URL: /a.js'))).toBe(true);
    // Hébergeur qui sert la page HTML à la place du fichier disparu.
    expect(isStaleBundleError(new Error('Requiring unknown module "781".'))).toBe(true);
    expect(isStaleBundleError("SyntaxError: Unexpected token '<'")).toBe(true);
    expect(isStaleBundleError(new Error('Network request failed'))).toBe(false);
    expect(isStaleBundleError(null)).toBe(false);
  });

  it('recharge une fois, puis pas avant une minute (jamais en boucle)', () => {
    const store = memory();
    let reloads = 0;
    let now = 1_000_000;
    const deps = { store, reload: () => void reloads++, now: () => now };
    expect(reloadForStaleBundle(missing, deps)).toBe(true);
    expect(store.data.get(STALE_RELOAD_KEY)).toBe('1000000');
    expect(reloadForStaleBundle(missing, deps)).toBe(false);
    now += 61_000;
    expect(reloadForStaleBundle(missing, deps)).toBe(true);
    expect(reloads).toBe(2);
  });

  it('ne recharge pas pour une autre erreur ni sans mémoire de session', () => {
    let reloads = 0;
    const reload = () => void reloads++;
    expect(reloadForStaleBundle(new Error('boom'), { store: memory(), reload, now: () => 0 })).toBe(
      false,
    );
    expect(reloadForStaleBundle(missing, { store: null, reload, now: () => 0 })).toBe(false);
    expect(reloads).toBe(0);
  });
});
