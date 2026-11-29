import { afterAll, describe, expect, it } from 'vitest';
import { createSql } from './client';
import { createPostgresMenuPhotoMirrorStore } from './menu-photo-mirrors';

/** Nécessite DATABASE_URL sur une base migrée et chargée avec supabase/seed.sql. */
const url = process.env.DATABASE_URL;

describe.skipIf(!url)('MenuPhotoMirrorStore Postgres (ADR 0034)', () => {
  const sql = createSql(url ?? '', { max: 4 });
  const store = createPostgresMenuPhotoMirrorStore(sql);
  const A = '00000000-0000-4000-8000-000000000a34';
  const B = '00000000-0000-4000-8000-000000000b34';
  const HASH = 'f'.repeat(64);
  const OTHER = 'e'.repeat(64);
  const SOURCE =
    'https://storage.googleapis.com/download/storage/v1/b/youtill-medias-storage/o/x.png';
  afterAll(async () => {
    await sql`delete from public.tenants where id in (${A}, ${B})`;
    await sql.end();
  });

  it('enregistre échec puis réussite, partage la copie et cloisonne les enseignes', async () => {
    await sql`insert into public.tenants (id, name, subdomain, splash360_id) values
              (${A}, 'Photos A', 'essai-photos-a', 'S360-PH-A'),
              (${B}, 'Photos B', 'essai-photos-b', 'S360-PH-B') on conflict do nothing`;
    expect(await store.listForTenant(A)).toEqual([]);
    expect(await store.findReady(HASH)).toBeNull();

    await store.record({
      tenantId: A,
      sourceUrlHash: HASH,
      sourceUrl: SOURCE,
      status: 'failed',
      error: 'x'.repeat(500),
    });
    const [failed] = await store.listForTenant(A);
    expect(failed).toMatchObject({ sourceUrlHash: HASH, status: 'failed', objectPath: null });
    expect(await store.findReady(HASH)).toBeNull();

    await store.record({
      tenantId: A,
      sourceUrlHash: HASH,
      sourceUrl: SOURCE,
      status: 'ready',
      objectPath: `${HASH}.png`,
      bytes: 150_000,
    });
    expect(await store.listForTenant(A)).toEqual([
      expect.objectContaining({ status: 'ready', objectPath: `${HASH}.png` }),
    ]);
    const [row] = await sql<{ attempts: number; last_error: string | null }[]>`
      select attempts, last_error from public.menu_photo_mirrors
      where tenant_id = ${A} and source_url_hash = ${HASH}`;
    expect(row).toEqual({ attempts: 2, last_error: null });

    // Une autre enseigne retrouve la copie sans rien voir des lignes de A.
    expect(await store.findReady(HASH)).toEqual({ objectPath: `${HASH}.png`, bytes: 150_000 });
    expect(await store.findReady(OTHER)).toBeNull();
    expect(await store.listForTenant(B)).toEqual([]);
  });
});
