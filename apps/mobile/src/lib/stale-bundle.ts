/**
 * Site web publié pendant qu'une page est ouverte : les fichiers de l'ancienne version
 * (`_expo/static/js/web/…`) n'existent plus et l'écran demandé reste blanc. On recharge alors la
 * page une fois, pour prendre la nouvelle version ; jamais en boucle (une fois par minute au plus).
 */

/**
 * Messages d'Expo (Metro) quand un morceau de l'application ne se charge pas : fichier en 404
 * (« Loading module … failed »), ou page HTML servie à sa place (module jamais déclaré, puis
 * « Requiring unknown module » ; « Unexpected token '<' » en lisant le HTML comme du code).
 */
const STALE_BUNDLE =
  /Loading module .+ failed|Failed to load split bundle|ChunkLoadError|Requiring unknown module|Unexpected token '<'/i;

export const STALE_RELOAD_KEY = 'stale-bundle-reload-at';
const STALE_RELOAD_GAP_MS = 60_000;

export function isStaleBundleError(error: unknown): boolean {
  if (error instanceof Error)
    return STALE_BUNDLE.test(error.message) || error.name === 'ChunkLoadError';
  return typeof error === 'string' && STALE_BUNDLE.test(error);
}

/** Mémoire de session du navigateur (absente ou bloquée : pas de rechargement). */
export interface ReloadStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

/**
 * Recharge la page si l'erreur vient d'une version disparue, au plus une fois par minute.
 * Renvoie true si le rechargement est lancé.
 */
export function reloadForStaleBundle(
  error: unknown,
  deps: { store: ReloadStore | null; reload: () => void; now: () => number },
): boolean {
  if (!deps.store || !isStaleBundleError(error)) return false;
  try {
    const last = Number(deps.store.getItem(STALE_RELOAD_KEY) ?? 0);
    const now = deps.now();
    if (Number.isFinite(last) && now - last < STALE_RELOAD_GAP_MS) return false;
    deps.store.setItem(STALE_RELOAD_KEY, String(now));
  } catch {
    return false;
  }
  deps.reload();
  return true;
}

/** Version du navigateur : `sessionStorage` et `location.reload`, rien hors du web. */
export function reloadBrowserForStaleBundle(error: unknown): boolean {
  if (typeof window === 'undefined' || typeof window.location?.reload !== 'function') return false;
  let store: ReloadStore | null = null;
  try {
    store = window.sessionStorage;
  } catch {
    store = null;
  }
  return reloadForStaleBundle(error, {
    store,
    reload: () => window.location.reload(),
    now: () => Date.now(),
  });
}
