-- Consentements des membres du club (ADR 0032) : RLS active, invisible pour anon et
-- authenticated, journal en ajout seul (seule l'anonymisation de l'effacement est permise).
begin;
select plan(8);
select ok((select relrowsecurity from pg_class where oid = 'public.loyalty_member_consents'::regclass),
  'RLS active sur loyalty_member_consents');
insert into public.tenants (id, name, subdomain, splash360_id) values
  ('ffffffff-0000-4000-8000-000000000002', 'G', 'test-g', 'T-G');
insert into public.loyalty_member_consents (tenant_id, member_id, kind, granted, document_version, source)
  values ('ffffffff-0000-4000-8000-000000000002', 'membre-1', 'terms', true, '2026-11-29', 'signup'),
         ('ffffffff-0000-4000-8000-000000000002', 'membre-1', 'marketing_sms', true, '2026-11-29', 'signup');

set local role anon;
select is_empty($$ select * from public.loyalty_member_consents $$, 'anon ne lit aucun consentement');
select throws_ok(
  $$ insert into public.loyalty_member_consents (tenant_id, member_id, kind, granted, document_version, source)
     values ('ffffffff-0000-4000-8000-000000000002', 'x', 'terms', true, 'v', 'signup') $$,
  '42501', null, 'anon n’écrit aucun consentement');
reset role;
set local role authenticated;
select is_empty($$ select * from public.loyalty_member_consents $$,
  'authenticated ne lit aucun consentement');
reset role;

select throws_ok(
  $$ update public.loyalty_member_consents set granted = false where member_id = 'membre-1' $$,
  '23514', null, 'un consentement enregistré ne se modifie pas (ajout seul)');
select throws_ok(
  $$ insert into public.loyalty_member_consents (tenant_id, member_id, kind, granted, document_version, source)
     values ('ffffffff-0000-4000-8000-000000000002', 'membre-1', 'push', true, 'v', 'signup') $$,
  '23514', null, 'type de consentement inconnu refusé');
select lives_ok(
  $$ update public.loyalty_member_consents set member_id = '_efface_' where member_id = 'membre-1' $$,
  'l’effacement du compte anonymise les lignes');
select is((select count(*)::int from public.loyalty_member_consents where member_id = '_efface_'), 2,
  'preuve anonymisée conservée');
select * from finish();
rollback;
