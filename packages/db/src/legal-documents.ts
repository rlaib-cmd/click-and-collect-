import {
  DEFAULT_DOCUMENT_VERSIONS,
  nextDocumentVersion,
  type LegalDocumentKind,
} from '@splash360/core';
import type { Sql } from './client';

/** Version publiée d'un document légal de l'enseigne (lot 27, ADR 0033). */
export interface LegalDocument {
  readonly kind: LegalDocumentKind;
  readonly version: string;
  readonly body: string;
  readonly publishedAt: string;
  readonly publishedBy: string;
}

/**
 * Documents légaux d'une enseigne : chaque publication ajoute une version (jamais modifiée) ;
 * le document actuel est la dernière publiée.
 */
export interface LegalDocumentStore {
  /** Dernière version publiée de chaque document (absent : rien publié). */
  current(tenantId: string): Promise<Partial<Record<LegalDocumentKind, LegalDocument>>>;
  /**
   * Publie un nouveau texte. Version : la date du jour `today` (AAAA-MM-JJ, heure de Paris), ou
   * « .2 », « .3 »… après une publication le même jour (ou le jour du texte d'attente).
   */
  publish(input: {
    tenantId: string;
    kind: LegalDocumentKind;
    body: string;
    publishedBy: string;
    today: string;
  }): Promise<LegalDocument>;
  /** Versions publiées d'un document, de la plus récente à la plus ancienne. */
  history(tenantId: string, kind: LegalDocumentKind, limit: number): Promise<LegalDocument[]>;
}

interface Row {
  kind: LegalDocumentKind;
  version: string;
  body: string;
  published_at: Date;
  published_by: string;
}

const toDocument = (r: Row): LegalDocument => ({
  kind: r.kind,
  version: r.version,
  body: r.body,
  publishedAt: r.published_at.toISOString(),
  publishedBy: r.published_by,
});

export function createPostgresLegalDocumentStore(sql: Sql): LegalDocumentStore {
  return {
    async current(tenantId) {
      const rows = await sql<Row[]>`
        select distinct on (kind) kind, version, body, published_at, published_by
        from public.legal_document_versions where tenant_id = ${tenantId}
        order by kind, id desc`;
      return Object.fromEntries(rows.map((r) => [r.kind, toDocument(r)]));
    },
    async publish({ tenantId, kind, body, publishedBy, today }) {
      return sql.begin(async (tx) => {
        // Deux publications simultanées du même document : l'une attend l'autre (version suivante).
        await tx`select pg_advisory_xact_lock(hashtext(${`legal:${tenantId}:${kind}`}))`;
        const [last] = await tx<{ version: string }[]>`
          select version from public.legal_document_versions
          where tenant_id = ${tenantId} and kind = ${kind}
          order by id desc limit 1`;
        const version = nextDocumentVersion(
          last?.version ?? DEFAULT_DOCUMENT_VERSIONS[kind],
          today,
        );
        const [row] = await tx<Row[]>`
          insert into public.legal_document_versions (tenant_id, kind, version, body, published_by)
          values (${tenantId}, ${kind}, ${version}, ${body}, ${publishedBy})
          returning kind, version, body, published_at, published_by`;
        if (!row) throw new Error('Publication impossible');
        return toDocument(row);
      });
    },
    async history(tenantId, kind, limit) {
      const rows = await sql<Row[]>`
        select kind, version, body, published_at, published_by
        from public.legal_document_versions where tenant_id = ${tenantId} and kind = ${kind}
        order by id desc limit ${limit}`;
      return rows.map(toDocument);
    },
  };
}

/** Version en mémoire, pour les tests de routes. */
export function createMemoryLegalDocumentStore(
  now: () => Date = () => new Date(),
): LegalDocumentStore {
  const versions: (LegalDocument & { tenantId: string })[] = [];
  const of = (tenantId: string, kind: LegalDocumentKind) =>
    versions.filter((v) => v.tenantId === tenantId && v.kind === kind).reverse();
  const strip = ({ tenantId: _t, ...d }: LegalDocument & { tenantId: string }): LegalDocument => d;
  return {
    current(tenantId) {
      const out: Partial<Record<LegalDocumentKind, LegalDocument>> = {};
      for (const v of versions) if (v.tenantId === tenantId) out[v.kind] = strip(v);
      return Promise.resolve(out);
    },
    publish({ tenantId, kind, body, publishedBy, today }) {
      const last = of(tenantId, kind)[0];
      const doc = {
        tenantId,
        kind,
        body,
        publishedBy,
        version: nextDocumentVersion(last?.version ?? DEFAULT_DOCUMENT_VERSIONS[kind], today),
        publishedAt: now().toISOString(),
      };
      versions.push(doc);
      return Promise.resolve(strip(doc));
    },
    history: (tenantId, kind, limit) =>
      Promise.resolve(of(tenantId, kind).slice(0, limit).map(strip)),
  };
}
