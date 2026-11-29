-- Visuel d'accueil (ADR 0035) : https uniquement, facultatif, cloisonné comme le reste du thème.
begin;
select plan(4);

insert into public.tenants (id, name, subdomain, splash360_id) values
  ('eeeeeeee-0000-4000-8000-000000000001', 'E', 'test-e', 'T-E');
insert into public.tenant_theme (tenant_id) values ('eeeeeeee-0000-4000-8000-000000000001');

select is((select hero_image_url from public.tenant_theme
           where tenant_id = 'eeeeeeee-0000-4000-8000-000000000001'), null,
  'sans visuel par défaut');

select lives_ok($$
  update public.tenant_theme set hero_image_url = 'https://cdn.example.fr/affiche.jpg'
  where tenant_id = 'eeeeeeee-0000-4000-8000-000000000001'
$$, 'visuel https enregistré');

select throws_ok($$
  update public.tenant_theme set hero_image_url = 'http://cdn.example.fr/affiche.jpg'
  where tenant_id = 'eeeeeeee-0000-4000-8000-000000000001'
$$, '23514', null, 'visuel hors https refusé');

set local role anon;
select is((select count(*)::int from public.tenant_theme
           where tenant_id = 'eeeeeeee-0000-4000-8000-000000000001'), 0,
  'anon ne lit pas tenant_theme directement');
reset role;

select * from finish();
rollback;
