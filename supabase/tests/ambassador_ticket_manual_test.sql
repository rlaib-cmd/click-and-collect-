-- Lot 30 (ADR 0039) : ticket illisible sur le téléphone, saisi à la main avec son total.
begin;
select plan(6);

insert into public.tenants (id, name, subdomain, splash360_id) values
  ('eeeeeeee-0000-4000-8000-000000000030', 'M', 'test-m30', 'T-M30');

select lives_ok($$
  insert into public.ambassador_entries (tenant_id, member_id, ticket_ref, instagram_handle,
    bonus_points, needs_review, ticket_check, ticket_total_cents)
  values ('eeeeeeee-0000-4000-8000-000000000030', 'm1', 'T2611-C1907-00457', 'client.test', 50,
    true, 'manual', 1230) $$,
  'ticket saisi à la main avec son total : à vérifier');

select throws_ok($$
  insert into public.ambassador_entries (tenant_id, member_id, ticket_ref, instagram_handle,
    bonus_points, ticket_check)
  values ('eeeeeeee-0000-4000-8000-000000000030', 'm1', 'BB-3001', 'client.test', 50, 'manual') $$,
  '23514', null, 'ticket saisi à la main sans total : refusé');

select throws_ok($$
  insert into public.ambassador_entries (tenant_id, member_id, ticket_ref, instagram_handle,
    bonus_points, ticket_check, ticket_id, ticket_total_cents)
  values ('eeeeeeee-0000-4000-8000-000000000030', 'm1', 'BB-3002', 'client.test', 50, 'manual',
    '6f1c1c2e-0000-4000-8000-0000000000a1', 1230) $$,
  '23514', null, 'ticket saisi à la main avec un identifiant de vente : refusé');

select throws_ok($$
  insert into public.ambassador_entries (tenant_id, member_id, ticket_ref, instagram_handle,
    bonus_points, ticket_check, ticket_total_cents, ticket_date)
  values ('eeeeeeee-0000-4000-8000-000000000030', 'm1', 'BB-3003', 'client.test', 50, 'manual',
    1230, '2026-11-24') $$,
  '23514', null, 'ticket saisi à la main : pas de journée');

select throws_ok($$
  insert into public.ambassador_entries (tenant_id, member_id, ticket_ref, instagram_handle,
    bonus_points, ticket_total_cents)
  values ('eeeeeeee-0000-4000-8000-000000000030', 'm1', 'BB-3004', 'client.test', 50, 1230) $$,
  '23514', null, 'ticket non vérifié : toujours sans total');

set local role authenticated;
select is((select count(*)::int from public.ambassador_entries
  where tenant_id = 'eeeeeeee-0000-4000-8000-000000000030'), 0,
  'authenticated ne lit aucune participation');
reset role;

select * from finish();
rollback;
