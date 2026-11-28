-- Lot 27 (ADR 0033) : documents légaux publiés par l'enseigne au back-office (conditions
-- générales, règlement du programme de fidélité, politique de confidentialité). Une ligne par
-- version publiée, jamais modifiée : la version enregistrée avec un consentement
-- (loyalty_member_consents.document_version) retrouve toujours le texte accepté.
-- Serveur uniquement (RLS active, aucune politique), comme les autres tables du back-office.
create table public.legal_document_versions (
  id bigint generated always as identity primary key,
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  kind text not null check (kind in ('terms', 'loyalty_rules', 'privacy')),
  -- Date de publication (heure de Paris), suivie de « .N » pour une nouvelle publication le même jour.
  version text not null check (version ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}(\.[0-9]{1,3})?$'),
  body text not null check (length(btrim(body)) between 1 and 100000),
  -- Ordre de publication : identifiant croissant (attribué après le verrou de publication).
  published_at timestamptz not null default clock_timestamp(),
  -- E-mail du compte qui a publié (journal d'audit en parallèle).
  published_by text not null check (length(published_by) between 1 and 200),
  unique (tenant_id, kind, version)
);

create index legal_document_versions_current_idx
  on public.legal_document_versions (tenant_id, kind, id desc);

alter table public.legal_document_versions enable row level security;

comment on table public.legal_document_versions is
  'Versions publiées des documents légaux d''une enseigne (ajout seul) ; lu et écrit par le serveur uniquement.';

-- Ajout seul : une version publiée ne se modifie pas (une correction = une nouvelle version).
create function public.legal_document_versions_append_only() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'legal_document_versions : une version publiée ne se modifie pas'
    using errcode = 'check_violation';
end;
$$;

create trigger legal_document_versions_append_only before update on public.legal_document_versions
for each row execute function public.legal_document_versions_append_only();
