import { TERMS_VERSION } from '@splash360/core';
import { afterAll, describe, expect, it } from 'vitest';
import { createSql } from './client';
import { createPostgresLegalDocumentStore } from './legal-documents';

/** Nécessite DATABASE_URL sur une base migrée et chargée avec supabase/seed.sql. */
const url = process.env.DATABASE_URL;

describe.skipIf(!url)('LegalDocumentStore Postgres (lot 27)', () => {
  const sql = createSql(url ?? '', { max: 4 });
  const store = createPostgresLegalDocumentStore(sql);
  const TENANT = '00000000-0000-4000-8000-0000000003f7';
  const OTHER = '00000000-0000-4000-8000-000000000002';
  afterAll(async () => {
    await sql`delete from public.tenants where id = ${TENANT}`;
    await sql.end();
  });

  it('publie des versions datées, jamais deux fois la même, et cloisonne les enseignes', async () => {
    await sql`insert into public.tenants (id, name, subdomain, splash360_id)
              values (${TENANT}, 'Légal', 'essai-legal-lot27', 'S360-LEGAL27') on conflict do nothing`;
    expect(await store.current(TENANT)).toEqual({});
    const first = await store.publish({
      tenantId: TENANT,
      kind: 'terms',
      body: 'CGV v1',
      publishedBy: 'gerant@test.fr',
      today: '2026-12-02',
    });
    expect(first).toMatchObject({ kind: 'terms', version: '2026-12-02', body: 'CGV v1' });
    // Deux publications simultanées le même jour : versions .2 et .3, sans conflit.
    const [a, b] = await Promise.all(
      ['CGV v2', 'CGV v3'].map((body) =>
        store.publish({
          tenantId: TENANT,
          kind: 'terms',
          body,
          publishedBy: 'gerant@test.fr',
          today: '2026-12-02',
        }),
      ),
    );
    expect([a?.version, b?.version].sort()).toEqual(['2026-12-02.2', '2026-12-02.3']);
    const privacy = await store.publish({
      tenantId: TENANT,
      kind: 'privacy',
      body: 'Politique',
      publishedBy: 'gerant@test.fr',
      today: TERMS_VERSION,
    });
    // Même jour que la version du texte d'attente : jamais confondue avec lui.
    expect(privacy.version).toBe(`${TERMS_VERSION}.2`);
    const current = await store.current(TENANT);
    expect(current.terms?.version).toBe('2026-12-02.3');
    expect(current.privacy?.body).toBe('Politique');
    expect(current.loyalty_rules).toBeUndefined();
    expect((await store.history(TENANT, 'terms', 10)).map((d) => d.version)).toHaveLength(3);
    expect(await store.current(OTHER)).not.toHaveProperty('privacy', current.privacy);
  });
});
