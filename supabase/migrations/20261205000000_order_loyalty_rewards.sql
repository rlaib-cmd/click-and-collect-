-- Lot 28 (ADR 0036) : plusieurs cadeaux fidélité dans une commande.
-- Chaque cadeau (palier, produit offert, points, remise, libellé) est figé avec la commande.
-- Les colonnes existantes restent remplies : `loyalty_reward_id` et `loyalty_reward_product_id`
-- avec le premier cadeau, `loyalty_reward_points` avec la somme des points (réservation, ADR 0013).
alter table public.orders
  add column loyalty_rewards jsonb not null default '[]'::jsonb
    check (jsonb_typeof(loyalty_rewards) = 'array' and jsonb_array_length(loyalty_rewards) <= 50);

comment on column public.orders.loyalty_rewards is
  'Cadeaux fidélité de la commande (lot 28) : [{rewardId, name, productId, costPoints, discountCents}], figés à la commande.';
