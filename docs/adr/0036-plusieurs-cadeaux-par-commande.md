# ADR 0036 — Plusieurs cadeaux fidélité dans une commande

- Statut : Acceptée
- Date : 29/11/2026
- Lot : 28

## Contexte

Jusqu'ici, une commande portait **un seul cadeau** (un palier, un produit offert) et devait garder
au moins 0,50 € à payer. Le propriétaire (29/11) veut que le client puisse prendre, dans la même
commande, des cadeaux de plusieurs paliers en additionnant leurs points, sans dépasser son solde.

Décisions du propriétaire (29/11) :

1. le **même palier plusieurs fois** est permis (2 × « Menu offert » avec 600 points) ;
2. **aucun maximum** de cadeaux : une commande **entièrement offerte** (0 €) est permise ;
3. **code promo et cadeaux ne se cumulent pas** ;
4. chez YouFID, **un appel à la route 6 par cadeau**.

## Décision

**Règle (`packages/core`, `applyRewards`)**

- Chaque cadeau offre **une unité** d'un produit du panier qui fait partie de son palier (produits
  listés ou catégories, lot 16). Deux cadeaux sur le même produit demandent deux unités au panier ;
  les cadeaux sont répartis sur les lignes du produit, dans l'ordre du panier.
- **Somme des points des paliers ≤ points disponibles** (solde moins les réservations des
  commandes en cours, ADR 0013), recontrôlée sous verrou du membre à la création de la commande.
- Chaque cadeau déduit le **prix de base** d'une unité (les options restent payées). La remise
  totale ne dépasse jamais le total : la commande peut tomber à 0 €.
- Les articles offerts sont réservés : les promotions de catalogue de la caisse ne les remisent
  pas (`rewardUnitsByLine`, lot 24).
- Un code promo envoyé avec des cadeaux est refusé (`promo_not_with_rewards`) ; l'application ne
  l'envoie pas tant qu'il y a des cadeaux et l'explique.

**Commande à 0 €** : rien à encaisser par carte (Stripe refuse sous 0,50 €). Elle suit le chemin
du paiement sur place, pour 0 € : confirmée tout de suite, envoyée en caisse, terminée à la
remise ou à l'encaissement en caisse — sans exiger que le restaurant propose le paiement sur
place (le client est forcément membre). Elle n'est jamais « payée » au sens Stripe : la règle
« payée seulement sur webhook Stripe vérifié » reste entière. Points réservés jusqu'à la remise,
débités alors (comme sur place, ADR 0010) ; elle ne rapporte aucun point (0 € payé).
Entre 0,01 € et 0,49 € à payer, le paiement en ligne reste refusé (`below_online_payment_minimum`) :
le client paie sur place si le restaurant le propose, ou retire un cadeau.

**Données** : migration `20261205000000_order_loyalty_rewards.sql`, colonne
`orders.loyalty_rewards` (jsonb, ≤ 50 entrées) : palier, nom, produit, points et remise de
chaque cadeau, figés à la commande. Les colonnes existantes restent remplies pour la
compatibilité : `loyalty_reward_id` et `loyalty_reward_product_id` = premier cadeau,
`loyalty_reward_points` = **somme** des points (réservations). Une commande d'avant le lot 28 se
relit comme une liste d'un cadeau.

**Échanges** : `quoteRequest.loyalty.rewards` (liste palier + produit) ; l'ancienne forme
(`rewardId`, `rewardProductId`) reste acceptée pour l'application 1.2.1 installée. Le devis rend
`loyalty.rewards` (avec points et remise) et `rewardPoints`, en plus des anciens champs ; le suivi
rend `giftUnits` par ligne.

**YouFID** : un appel à la route 6 (`transformToPresent`) par cadeau, chacun idempotent
(`order:<id>:redeem`, puis `:redeem:2`, `:redeem:3`…) ; un rejeu ne redébite pas un cadeau déjà
passé. Démonstration : un seul mouvement pour tous les cadeaux.

**Caisse** : une remise d'article « Cadeau fidélité » par cadeau, sur l'unité offerte.

## Conséquences

- Le client voit au récapitulatif ses cadeaux, les points qui lui restent, et peut retirer un
  cadeau ; chaque produit d'un palier débloqué s'ajoute à chaque appui.
- Une commande offerte bloque ses points jusqu'à sa remise ; une commande jamais remise doit être
  annulée au back-office pour les libérer (comme une commande sur place).
- L'erreur `reward_needs_paid_items` n'est plus envoyée (gardée dans le contrat pour les
  anciennes versions).
