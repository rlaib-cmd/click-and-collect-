import type { MenuDto } from '@splash360/contracts';
import type { MenuPhotoMirrorStore } from '@splash360/db';
import { LOGO_CONTENT_TYPES, sniffLogo, type AssetStorage, type LogoFormat } from '../admin/logo';
import {
  isMirrorableSource,
  MAX_MENU_PHOTO_BYTES,
  objectPathFor,
  renderUrl,
  rewriteMenuImages,
  sourceUrlHash,
} from './photo-url';

/** Photos de la carte servies allégées (ADR 0034). */
export interface MenuPhotos {
  /**
   * Remplace les photos déjà copiées par leur adresse transformée et programme, en tâche de fond,
   * la copie des autres. Ne lève jamais : en cas de doute, la carte garde ses adresses d'origine.
   */
  rewrite(tenantId: string, dto: MenuDto): Promise<MenuDto>;
  /** Fin des copies en cours (tests, arrêt propre). */
  idle(): Promise<void>;
}

export interface MenuPhotosDeps {
  readonly store: MenuPhotoMirrorStore;
  /** Bucket `menu-photos` (Supabase Storage, clé de service côté serveur uniquement). */
  readonly storage: AssetStorage;
  readonly supabaseUrl: string;
  readonly fetch?: typeof fetch;
  /** Tâche de fond (`EdgeRuntime.waitUntil` sur Supabase Edge) ; défaut : promesse détachée. */
  readonly background?: (name: string, task: Promise<unknown>) => void;
  readonly log?: (message: string, data?: Record<string, unknown>) => void;
  readonly now?: () => Date;
  /** Copies simultanées (défaut 4). */
  readonly concurrency?: number;
  /** Délai maximal d'un téléchargement (défaut 10 s). */
  readonly timeoutMs?: number;
  /** Relecture de l'état des copies d'une enseigne (défaut 60 s : autres instances). */
  readonly refreshMs?: number;
  /** Nouvel essai d'une copie en échec (défaut 6 h). */
  readonly retryAfterMs?: number;
  readonly maxBytes?: number;
}

type Known = { readonly objectPath: string | null; readonly at: number };
interface Job {
  readonly tenantId: string;
  readonly url: string;
  readonly hash: string;
}

/** File bornée : au-delà, les photos suivantes attendent la prochaine lecture de la carte. */
const MAX_QUEUE = 2000;
const MAX_HASH_MEMO = 5000;

class MirrorError extends Error {}

/** Lit le corps sans dépasser `max` octets (null : trop lourd). */
async function readCapped(res: Response, max: number): Promise<Uint8Array | null> {
  if (!res.body) {
    const bytes = new Uint8Array(await res.arrayBuffer());
    return bytes.length > max ? null : bytes;
  }
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.length;
    if (total > max) {
      await reader.cancel().catch(() => undefined);
      return null;
    }
    chunks.push(value);
  }
  const out = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    out.set(c, offset);
    offset += c.length;
  }
  return out;
}

export function createMenuPhotos(deps: MenuPhotosDeps): MenuPhotos {
  const doFetch = deps.fetch ?? fetch;
  const now = () => (deps.now?.() ?? new Date()).getTime();
  const log = deps.log ?? (() => undefined);
  const concurrency = Math.max(1, deps.concurrency ?? 4);
  const timeoutMs = deps.timeoutMs ?? 10_000;
  const refreshMs = deps.refreshMs ?? 60_000;
  const retryAfterMs = deps.retryAfterMs ?? 6 * 3_600_000;
  const maxBytes = deps.maxBytes ?? MAX_MENU_PHOTO_BYTES;
  const background =
    deps.background ??
    ((name: string, task: Promise<unknown>) => {
      void task.catch((error: unknown) =>
        log('Tâche de fond en échec', { task: name, error: String(error) }),
      );
    });

  // État des copies par enseigne, relu au plus toutes les `refreshMs`.
  const tenants = new Map<string, { loadedAt: number; known: Promise<Map<string, Known>> }>();
  const hashes = new Map<string, string>();
  const queue: Job[] = [];
  const queued = new Set<string>();
  let draining: Promise<void> | null = null;

  const hashOf = (url: string) => {
    let h = hashes.get(url);
    if (!h) {
      if (hashes.size >= MAX_HASH_MEMO) hashes.clear();
      h = sourceUrlHash(url);
      hashes.set(url, h);
    }
    return h;
  };

  const load = (tenantId: string): Promise<Map<string, Known>> => {
    const entry = tenants.get(tenantId);
    if (entry && now() - entry.loadedAt < refreshMs) return entry.known;
    const known = deps.store
      .listForTenant(tenantId)
      .then(
        (rows) =>
          new Map(
            rows.map((r) => [
              r.sourceUrlHash,
              { objectPath: r.objectPath, at: r.updatedAt.getTime() },
            ]),
          ),
      );
    tenants.set(tenantId, { loadedAt: now(), known });
    // Lecture en échec : pas gardée, la lecture suivante réessaie.
    known.catch(() => tenants.delete(tenantId));
    return known;
  };

  const remember = (tenantId: string, hash: string, objectPath: string | null) => {
    const entry = tenants.get(tenantId);
    void entry?.known.then(
      (m) => m.set(hash, { objectPath, at: now() }),
      () => undefined,
    );
  };

  async function download(url: string): Promise<{ bytes: Uint8Array; format: LogoFormat }> {
    let res: Response;
    try {
      // Pas de redirection suivie : la liste des sources admises ne peut pas être contournée.
      res = await doFetch(url, { redirect: 'error', signal: AbortSignal.timeout(timeoutMs) });
    } catch (error) {
      throw new MirrorError(
        error instanceof Error && error.name === 'TimeoutError' ? 'timeout' : 'fetch_failed',
      );
    }
    if (!res.ok) {
      await res.body?.cancel().catch(() => undefined);
      throw new MirrorError(`http_${res.status}`);
    }
    if (!/^image\//i.test(res.headers.get('content-type') ?? '')) {
      await res.body?.cancel().catch(() => undefined);
      throw new MirrorError('not_an_image');
    }
    const declared = Number(res.headers.get('content-length') ?? '0');
    if (declared > maxBytes) {
      await res.body?.cancel().catch(() => undefined);
      throw new MirrorError('too_large');
    }
    // Le délai court aussi pendant la lecture du corps (même signal).
    const bytes = await readCapped(res, maxBytes).catch((error: unknown) => {
      throw new MirrorError(
        error instanceof Error && error.name === 'TimeoutError' ? 'timeout' : 'fetch_failed',
      );
    });
    if (!bytes) throw new MirrorError('too_large');
    if (bytes.length === 0) throw new MirrorError('empty');
    // Format réel d'après les octets (jamais d'après l'en-tête) : PNG, JPEG ou WebP seulement.
    const format = sniffLogo(bytes);
    if (!format) throw new MirrorError('unsupported_format');
    return { bytes, format };
  }

  async function mirrorOne(job: Job): Promise<void> {
    const base = { tenantId: job.tenantId, sourceUrlHash: job.hash, sourceUrl: job.url };
    // Déjà copiée pour une autre enseigne : même fichier, aucun téléchargement.
    const existing = await deps.store.findReady(job.hash);
    if (existing) {
      await deps.store.record({ ...base, status: 'ready', ...existing });
      remember(job.tenantId, job.hash, existing.objectPath);
      return;
    }
    try {
      const { bytes, format } = await download(job.url);
      const objectPath = objectPathFor(job.hash, format);
      try {
        await deps.storage.put(objectPath, bytes, LOGO_CONTENT_TYPES[format]);
      } catch {
        throw new MirrorError('storage_failed');
      }
      await deps.store.record({ ...base, status: 'ready', objectPath, bytes: bytes.length });
      remember(job.tenantId, job.hash, objectPath);
    } catch (error) {
      if (!(error instanceof MirrorError)) throw error;
      log('Photo de la carte non copiée', {
        tenantId: job.tenantId,
        photo: job.hash.slice(0, 12),
        reason: error.message,
      });
      await deps.store.record({ ...base, status: 'failed', error: error.message });
      remember(job.tenantId, job.hash, null);
    }
  }

  async function worker(): Promise<void> {
    for (let job = queue.shift(); job; job = queue.shift()) {
      try {
        await mirrorOne(job);
      } catch (error) {
        log('Copie de photo en échec', {
          tenantId: job.tenantId,
          photo: job.hash.slice(0, 12),
          error: error instanceof Error ? error.message : String(error),
        });
      } finally {
        queued.delete(`${job.tenantId}:${job.hash}`);
      }
    }
  }

  const ensureDrain = () => {
    if (draining || queue.length === 0) return;
    const run = Promise.all(Array.from({ length: concurrency }, worker))
      .then(() => undefined)
      .finally(() => {
        draining = null;
        ensureDrain();
      });
    draining = run;
    background('photos de la carte', run);
  };

  return {
    async rewrite(tenantId, dto) {
      try {
        const known = await load(tenantId);
        const t = now();
        const result = rewriteMenuImages(dto, (url) => {
          if (!isMirrorableSource(url)) return null;
          const hash = hashOf(url);
          const state = known.get(hash);
          if (state?.objectPath) return renderUrl(deps.supabaseUrl, state.objectPath);
          if (state && t - state.at < retryAfterMs) return null;
          const key = `${tenantId}:${hash}`;
          if (!queued.has(key) && queue.length < MAX_QUEUE) {
            queued.add(key);
            queue.push({ tenantId, url, hash });
          }
          return null;
        });
        ensureDrain();
        return result;
      } catch (error) {
        log('Photos de la carte : adresses d’origine servies', {
          tenantId,
          error: error instanceof Error ? error.message : String(error),
        });
        return dto;
      }
    },
    async idle() {
      while (draining) await draining;
    },
  };
}
