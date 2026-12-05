-- Lot 30 (ADR 0039) : reconnaissance des photos sur le téléphone. Le ticket de caisse est lu sur
-- le téléphone ; s'il est illisible, le client tape le numéro et le total, et la participation
-- est vérifiée par l'équipe du restaurant (aucun crédit automatique).
--
-- Nouvel état de vérification du ticket :
-- * manual : ticket saisi à la main avec son total, sans identifiant de vente (l'équipe tranche).
alter table public.ambassador_entries
  drop constraint ambassador_entries_ticket_check_check,
  add constraint ambassador_entries_ticket_check_check check (ticket_check in (
    'unverified', 'pending', 'verified', 'unpaid', 'not_found', 'manual'
  )),
  drop constraint ambassador_entries_ticket_id,
  -- Ticket à rapprocher ⇔ identifiant connu ; journée, heure et total seulement avec un
  -- identifiant, sauf le total tapé d'un ticket saisi à la main (obligatoire dans ce cas).
  add constraint ambassador_entries_ticket_id check (
    (ticket_check in ('unverified', 'manual')) = (ticket_id is null)
    and (ticket_id is not null or (ticket_date is null and ticket_time is null))
    and (ticket_id is not null or (ticket_total_cents is not null) = (ticket_check = 'manual'))
    and (ticket_time is null or ticket_date is not null)
  );

comment on column public.ambassador_entries.ticket_check is
  'Vérification du ticket : unverified, pending, verified, unpaid, not_found (ADR 0025), manual (ADR 0039).';
