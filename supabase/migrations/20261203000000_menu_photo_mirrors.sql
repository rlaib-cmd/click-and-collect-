-- ADR 0034 : photos de la carte copiées dans Supabase Storage (bucket public `menu-photos`) puis
-- servies redimensionnées en WebP par les transformations d'image de Supabase (CDN).
-- Une ligne par enseigne et par photo source (empreinte SHA-256 de l'URL Splash360) ; le fichier
-- est partagé entre enseignes (même empreinte, même chemin, copié une seule fois).
-- Serveur uniquement (RLS active, aucune politique), comme les autres tables techniques.
create table public.menu_photo_mirrors (
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  source_url_hash text not null check (source_url_hash ~ '^[0-9a-f]{64}$'),
  source_url text not null check (length(source_url) between 9 and 2048 and source_url like 'https://%'),
  -- Chemin dans le bucket : empreinte de l'URL et extension du format réel (octets lus).
  object_path text check (object_path ~ '^[0-9a-f]{64}\.(png|jpg|webp)$'),
  status text not null check (status in ('ready', 'failed')),
  bytes integer check (bytes between 1 and 5242880),
  -- Motif court d'un échec (jamais de secret) ; nouvel essai après quelques heures.
  last_error text check (length(last_error) <= 200),
  attempts integer not null default 1 check (attempts >= 1),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (tenant_id, source_url_hash),
  constraint menu_photo_mirrors_ready check (
    (status = 'ready') = (object_path is not null and bytes is not null)
  )
);

-- Copie déjà faite pour une autre enseigne : réutilisée sans nouveau téléchargement.
create index menu_photo_mirrors_ready_idx
  on public.menu_photo_mirrors (source_url_hash) where status = 'ready';

alter table public.menu_photo_mirrors enable row level security;

comment on table public.menu_photo_mirrors is
  'Photos de la carte copiées dans le bucket menu-photos (ADR 0034) ; lu et écrit par le serveur uniquement.';

-- Bucket public en lecture, écrit uniquement par le serveur (clé de service).
-- Le schéma storage n'existe que sur Supabase (absent d'une base Postgres nue).
do $$
begin
  if exists (select 1 from pg_namespace where nspname = 'storage') then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values ('menu-photos', 'menu-photos', true, 5242880,
            array['image/png', 'image/jpeg', 'image/webp'])
    on conflict (id) do update set public = true, file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;
  end if;
end;
$$;
