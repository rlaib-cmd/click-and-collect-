-- Consentements des membres du club (RGPD, ADR 0032) : journal en ajout seul, preuve de chaque
-- acceptation ou retrait (article 7.1) : quoi, accordé ou non, version du document, date, source.
-- L'état actuel est la dernière ligne par type. Serveur uniquement (RLS active, aucune politique),
-- comme les autres tables du club.
create table public.loyalty_member_consents (
  id bigint generated always as identity primary key,
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  -- UUID (fidélité de test) ou usr_id YouFID ; « _efface_ » après « Supprimer mon compte ».
  member_id text not null check (length(member_id) between 1 and 100),
  kind text not null check (
    kind in ('terms', 'loyalty_rules', 'age', 'privacy_notice', 'marketing_sms', 'marketing_email')
  ),
  granted boolean not null,
  document_version text not null check (length(document_version) between 1 and 40),
  source text not null check (source in ('signup', 'signup_legacy', 'account', 'checkout')),
  recorded_at timestamptz not null default now()
);

create index loyalty_member_consents_member_idx
  on public.loyalty_member_consents (tenant_id, member_id, kind, recorded_at desc, id desc);

alter table public.loyalty_member_consents enable row level security;

comment on table public.loyalty_member_consents is
  'Journal des consentements des membres du club (ajout seul) ; lu et écrit par le serveur uniquement.';

-- Ajout seul : une ligne n'est jamais modifiée, sauf l'anonymisation de l'effacement du compte
-- (membre remplacé par « _efface_ », rien d'autre ne change).
create function public.loyalty_member_consents_append_only() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.member_id = '_efface_'
     and new.id = old.id and new.tenant_id = old.tenant_id and new.kind = old.kind
     and new.granted = old.granted and new.document_version = old.document_version
     and new.source = old.source and new.recorded_at = old.recorded_at then
    return new;
  end if;
  raise exception 'loyalty_member_consents : journal en ajout seul'
    using errcode = 'check_violation';
end;
$$;

create trigger loyalty_member_consents_append_only before update on public.loyalty_member_consents
for each row execute function public.loyalty_member_consents_append_only();
