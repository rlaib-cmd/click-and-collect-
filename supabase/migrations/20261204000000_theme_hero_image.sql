-- ADR 0035 : visuel d'accueil de l'enseigne (affiche de campagne), à la place du produit à la une.
-- La version publiée du design vit dans les colonnes de tenant_theme ; le brouillon (jsonb) prend
-- la nouvelle clé sans changement. null : produit à la une, comme avant.

alter table public.tenant_theme
  add column hero_image_url text
    check (hero_image_url is null or (hero_image_url ~ '^https://' and length(hero_image_url) <= 2048));

comment on column public.tenant_theme.hero_image_url is
  'Visuel d''accueil (affiche portrait, texte compris) ; null = produit à la une.';

-- Le visuel d'accueil va jusqu'à 3 Mo (logo : 2 Mo, contrôlé par le serveur) : limite du bucket
-- relevée. Le schéma storage n'existe que sur Supabase (absent d'une base Postgres nue).
do $$
begin
  if exists (select 1 from pg_namespace where nspname = 'storage') then
    update storage.buckets set file_size_limit = 3145728 where id = 'brand-assets';
  end if;
end;
$$;
