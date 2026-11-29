import type { Sql } from './client';

/** Photo de la carte copiée dans le bucket `menu-photos` (ADR 0034). */
export type MenuPhotoMirror =
  | {
      readonly sourceUrlHash: string;
      readonly status: 'ready';
      readonly objectPath: string;
      readonly updatedAt: Date;
    }
  | {
      readonly sourceUrlHash: string;
      readonly status: 'failed';
      readonly objectPath: null;
      readonly updatedAt: Date;
    };

export type MenuPhotoMirrorRecord =
  | {
      readonly tenantId: string;
      readonly sourceUrlHash: string;
      readonly sourceUrl: string;
      readonly status: 'ready';
      readonly objectPath: string;
      readonly bytes: number;
    }
  | {
      readonly tenantId: string;
      readonly sourceUrlHash: string;
      readonly sourceUrl: string;
      readonly status: 'failed';
      /** Motif court, sans secret (tronqué à 200 caractères). */
      readonly error: string;
    };

/**
 * Suivi des photos copiées : une ligne par enseigne et par photo source. Le fichier est partagé
 * entre enseignes (chemin tiré de l'empreinte de l'URL) : `findReady` évite une seconde copie.
 */
export interface MenuPhotoMirrorStore {
  /** Photos connues de l'enseigne (prêtes ou en échec). */
  listForTenant(tenantId: string): Promise<MenuPhotoMirror[]>;
  /** Copie prête de cette photo, quelle que soit l'enseigne ; null : jamais copiée. */
  findReady(sourceUrlHash: string): Promise<{ objectPath: string; bytes: number } | null>;
  /** Enregistre le résultat d'une copie (nouvel essai : la ligne est remplacée). */
  record(input: MenuPhotoMirrorRecord): Promise<void>;
}

interface Row {
  source_url_hash: string;
  status: 'ready' | 'failed';
  object_path: string | null;
  updated_at: Date;
}

const toMirror = (r: Row): MenuPhotoMirror =>
  r.status === 'ready' && r.object_path
    ? {
        sourceUrlHash: r.source_url_hash,
        status: 'ready',
        objectPath: r.object_path,
        updatedAt: r.updated_at,
      }
    : {
        sourceUrlHash: r.source_url_hash,
        status: 'failed',
        objectPath: null,
        updatedAt: r.updated_at,
      };

export function createPostgresMenuPhotoMirrorStore(sql: Sql): MenuPhotoMirrorStore {
  return {
    async listForTenant(tenantId) {
      const rows = await sql<Row[]>`
        select source_url_hash, status, object_path, updated_at
        from public.menu_photo_mirrors where tenant_id = ${tenantId}`;
      return rows.map(toMirror);
    },
    async findReady(sourceUrlHash) {
      const [row] = await sql<{ object_path: string; bytes: number }[]>`
        select object_path, bytes from public.menu_photo_mirrors
        where source_url_hash = ${sourceUrlHash} and status = 'ready'
        order by updated_at desc limit 1`;
      return row ? { objectPath: row.object_path, bytes: row.bytes } : null;
    },
    async record(input) {
      const ready = input.status === 'ready';
      const objectPath = ready ? input.objectPath : null;
      const bytes = ready ? input.bytes : null;
      const error = ready ? null : input.error.slice(0, 200);
      await sql`
        insert into public.menu_photo_mirrors
          (tenant_id, source_url_hash, source_url, object_path, status, bytes, last_error)
        values (${input.tenantId}, ${input.sourceUrlHash}, ${input.sourceUrl}, ${objectPath},
                ${input.status}, ${bytes}, ${error})
        on conflict (tenant_id, source_url_hash) do update set
          source_url = excluded.source_url,
          object_path = excluded.object_path,
          status = excluded.status,
          bytes = excluded.bytes,
          last_error = excluded.last_error,
          attempts = public.menu_photo_mirrors.attempts + 1,
          updated_at = now()`;
    },
  };
}
