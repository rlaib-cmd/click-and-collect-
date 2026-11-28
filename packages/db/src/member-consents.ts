import type { ConsentKind, ConsentLogEntry, ConsentRecord, ConsentSource } from '@splash360/core';
import { ERASED_MEMBER } from './ambassador';
import type { Sql } from './client';

/**
 * Consentements des membres du club (RGPD, ADR 0032) : journal en ajout seul, par enseigne et par
 * membre. L'état actuel est la dernière ligne de chaque type.
 */
export interface MemberConsentStore {
  /** Ajoute des lignes au journal (même horodatage pour un même envoi). */
  record(tenantId: string, memberId: string, records: readonly ConsentRecord[]): Promise<void>;
  /** Dernière ligne de chaque type pour ce membre. */
  current(tenantId: string, memberId: string): Promise<ConsentLogEntry[]>;
  /** Dernière ligne de chaque type, pour plusieurs membres (back-office). */
  currentForMembers(
    tenantId: string,
    memberIds: readonly string[],
  ): Promise<Map<string, ConsentLogEntry[]>>;
  /** Tout le journal du membre, du plus ancien au plus récent. */
  history(tenantId: string, memberId: string): Promise<ConsentLogEntry[]>;
  /**
   * Effacement du compte (ADR 0028) : les lignes du membre sont anonymisées (membre remplacé par
   * `ERASED_MEMBER`) ; la preuve des versions acceptées et des dates reste, sans personne derrière.
   */
  forgetMember(tenantId: string, memberId: string): Promise<number>;
}

interface Row {
  member_id: string;
  kind: ConsentKind;
  granted: boolean;
  document_version: string;
  source: ConsentSource;
  recorded_at: Date;
}

const toEntry = (r: Row): ConsentLogEntry => ({
  kind: r.kind,
  granted: r.granted,
  documentVersion: r.document_version,
  source: r.source,
  recordedAt: r.recorded_at.toISOString(),
});

export function createPostgresMemberConsentStore(sql: Sql): MemberConsentStore {
  async function latest(tenantId: string, memberIds: readonly string[]) {
    const byMember = new Map<string, ConsentLogEntry[]>();
    if (memberIds.length === 0) return byMember;
    const rows = await sql<Row[]>`
      select distinct on (member_id, kind)
        member_id, kind, granted, document_version, source, recorded_at
      from public.loyalty_member_consents
      where tenant_id = ${tenantId} and member_id in ${sql([...memberIds])}
      order by member_id, kind, recorded_at desc, id desc`;
    for (const r of rows) {
      const list = byMember.get(r.member_id) ?? [];
      list.push(toEntry(r));
      byMember.set(r.member_id, list);
    }
    return byMember;
  }
  return {
    async record(tenantId, memberId, records) {
      if (records.length === 0) return;
      await sql`insert into public.loyalty_member_consents ${sql(
        records.map((r) => ({
          tenant_id: tenantId,
          member_id: memberId,
          kind: r.kind,
          granted: r.granted,
          document_version: r.documentVersion,
          source: r.source,
        })),
      )}`;
    },
    async current(tenantId, memberId) {
      return (await latest(tenantId, [memberId])).get(memberId) ?? [];
    },
    currentForMembers: latest,
    async history(tenantId, memberId) {
      const rows = await sql<Row[]>`
        select member_id, kind, granted, document_version, source, recorded_at
        from public.loyalty_member_consents
        where tenant_id = ${tenantId} and member_id = ${memberId}
        order by recorded_at, id`;
      return rows.map(toEntry);
    },
    async forgetMember(tenantId, memberId) {
      const r = await sql`update public.loyalty_member_consents set member_id = ${ERASED_MEMBER}
        where tenant_id = ${tenantId} and member_id = ${memberId}`;
      return r.count;
    },
  };
}

/** Version en mémoire (tests, développement sans base). */
export function createMemoryMemberConsentStore(now: () => Date = () => new Date()) {
  const rows: { tenantId: string; memberId: string; entry: ConsentLogEntry }[] = [];
  const latest = (tenantId: string, memberId: string) => {
    const byKind = new Map<ConsentKind, ConsentLogEntry>();
    for (const r of rows)
      if (r.tenantId === tenantId && r.memberId === memberId) byKind.set(r.entry.kind, r.entry);
    return [...byKind.values()];
  };
  const store: MemberConsentStore = {
    record(tenantId, memberId, records) {
      const recordedAt = now().toISOString();
      for (const r of records) rows.push({ tenantId, memberId, entry: { ...r, recordedAt } });
      return Promise.resolve();
    },
    current: (tenantId, memberId) => Promise.resolve(latest(tenantId, memberId)),
    currentForMembers: (tenantId, memberIds) =>
      Promise.resolve(
        new Map(
          memberIds
            .map((id) => [id, latest(tenantId, id)] as const)
            .filter(([, list]) => list.length > 0),
        ),
      ),
    history: (tenantId, memberId) =>
      Promise.resolve(
        rows.filter((r) => r.tenantId === tenantId && r.memberId === memberId).map((r) => r.entry),
      ),
    forgetMember(tenantId, memberId) {
      let n = 0;
      for (const r of rows)
        if (r.tenantId === tenantId && r.memberId === memberId) {
          r.memberId = ERASED_MEMBER;
          n++;
        }
      return Promise.resolve(n);
    },
  };
  return Object.assign(store, {
    /** Tests : lignes brutes, membre compris. */
    rows: () => rows.map((r) => ({ tenantId: r.tenantId, memberId: r.memberId, ...r.entry })),
  });
}
