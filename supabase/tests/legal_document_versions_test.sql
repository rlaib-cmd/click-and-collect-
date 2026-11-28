-- Documents légaux de l'enseigne (lot 27, ADR 0033) : RLS active, invisibles pour anon et
-- authenticated, versions publiées jamais modifiées, une version par document et par enseigne.
begin;
select plan(8);
select ok((select relrowsecurity from pg_class where oid = 'public.legal_document_versions'::regclass),
  'RLS active sur legal_document_versions');
insert into public.tenants (id, name, subdomain, splash360_id) values
  ('ffffffff-0000-4000-8000-000000000027', 'L', 'test-legal', 'T-LEGAL');
insert into public.legal_document_versions (tenant_id, kind, version, body, published_by)
  values ('ffffffff-0000-4000-8000-000000000027', 'terms', '2026-12-02', 'CGV', 'gerant@test.fr');

set local role anon;
select is_empty($$ select * from public.legal_document_versions $$, 'anon ne lit aucun document');
select throws_ok(
  $$ insert into public.legal_document_versions (tenant_id, kind, version, body, published_by)
     values ('ffffffff-0000-4000-8000-000000000027', 'terms', '2026-12-03', 'x', 'x') $$,
  '42501', null, 'anon ne publie aucun document');
reset role;
set local role authenticated;
select is_empty($$ select * from public.legal_document_versions $$,
  'authenticated ne lit aucun document');
reset role;

select throws_ok(
  $$ update public.legal_document_versions set body = 'autre' where version = '2026-12-02' $$,
  '23514', null, 'une version publiée ne se modifie pas');
select throws_ok(
  $$ insert into public.legal_document_versions (tenant_id, kind, version, body, published_by)
     values ('ffffffff-0000-4000-8000-000000000027', 'terms', '2026-12-02', 'bis', 'x') $$,
  '23505', null, 'une même version n’est publiée qu’une fois');
select throws_ok(
  $$ insert into public.legal_document_versions (tenant_id, kind, version, body, published_by)
     values ('ffffffff-0000-4000-8000-000000000027', 'cookies', '2026-12-04', 'x', 'x') $$,
  '23514', null, 'type de document inconnu refusé');
select throws_ok(
  $$ insert into public.legal_document_versions (tenant_id, kind, version, body, published_by)
     values ('ffffffff-0000-4000-8000-000000000027', 'privacy', 'v2', 'x', 'x') $$,
  '23514', null, 'version hors format refusée');
select * from finish();
rollback;
