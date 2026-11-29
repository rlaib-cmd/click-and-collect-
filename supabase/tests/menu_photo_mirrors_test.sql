-- Photos de la carte copiées (ADR 0034) : RLS active, invisibles et non modifiables pour anon et
-- authenticated, contraintes de forme (empreinte, chemin, état prêt complet).
begin;
select plan(9);
select ok((select relrowsecurity from pg_class where oid = 'public.menu_photo_mirrors'::regclass),
  'RLS active sur menu_photo_mirrors');
insert into public.tenants (id, name, subdomain, splash360_id) values
  ('ffffffff-0000-4000-8000-000000000034', 'P', 'test-photos', 'T-PHOTOS');
insert into public.menu_photo_mirrors (tenant_id, source_url_hash, source_url, object_path, status, bytes)
  values ('ffffffff-0000-4000-8000-000000000034', repeat('a', 64),
          'https://storage.googleapis.com/x.png', repeat('a', 64) || '.png', 'ready', 1000);

set local role anon;
select is_empty($$ select * from public.menu_photo_mirrors $$, 'anon ne lit aucune photo');
select throws_ok(
  $$ insert into public.menu_photo_mirrors (tenant_id, source_url_hash, source_url, status, last_error)
     values ('ffffffff-0000-4000-8000-000000000034', repeat('b', 64), 'https://x.test/a.png', 'failed', 'x') $$,
  '42501', null, 'anon n’écrit aucune photo');
reset role;
set local role authenticated;
select is_empty($$ select * from public.menu_photo_mirrors $$, 'authenticated ne lit aucune photo');
-- Aucune politique : la mise à jour ne voit aucune ligne (sans erreur), la photo reste prête.
update public.menu_photo_mirrors set status = 'failed', object_path = null, bytes = null,
  last_error = 'x';
reset role;
select is((select status from public.menu_photo_mirrors where source_url_hash = repeat('a', 64)),
  'ready', 'authenticated ne modifie aucune photo');

select throws_ok(
  $$ insert into public.menu_photo_mirrors (tenant_id, source_url_hash, source_url, status)
     values ('ffffffff-0000-4000-8000-000000000034', 'pas-une-empreinte', 'https://x.test/a.png', 'failed') $$,
  '23514', null, 'empreinte hors format refusée');
select throws_ok(
  $$ insert into public.menu_photo_mirrors (tenant_id, source_url_hash, source_url, status)
     values ('ffffffff-0000-4000-8000-000000000034', repeat('c', 64), 'https://x.test/a.png', 'ready') $$,
  '23514', null, 'photo prête sans chemin ni taille refusée');
select throws_ok(
  $$ insert into public.menu_photo_mirrors (tenant_id, source_url_hash, source_url, object_path, status, bytes)
     values ('ffffffff-0000-4000-8000-000000000034', repeat('d', 64), 'https://x.test/a.png',
             '../autre/chemin.png', 'ready', 10) $$,
  '23514', null, 'chemin hors du format empreinte.extension refusé');
select throws_ok(
  $$ insert into public.menu_photo_mirrors (tenant_id, source_url_hash, source_url, status)
     values ('ffffffff-0000-4000-8000-000000000034', repeat('e', 64), 'http://x.test/a.png', 'failed') $$,
  '23514', null, 'source non https refusée');
select * from finish();
rollback;
