# Lot 28 — Plusieurs cadeaux dans une commande

**Demande** (propriétaire, 29/11, « Go lot 28 ») : choisir des cadeaux de plusieurs paliers dans
la même commande, en additionnant leurs points, sans dépasser le solde. Décisions : même palier
plusieurs fois, commande à 100 % offerte permise, pas de cumul avec un code promo, YouFID route 6
une fois par cadeau. ADR 0036.

## Ce qui est construit

| Étape | Contenu |
|---|---|
| 1 | **Règle** (`packages/core`) : `applyRewards` (plusieurs cadeaux, un article chacun, somme ≤ solde, 0 € permis), `rewardUnitsByLine` ; `applyReward` retiré ; tests |
| 2 | **Contrats** : `rewardChoiceSchema`, `loyalty.rewards` au devis (ancienne forme gardée), réponse `rewards` / `rewardPoints`, `giftUnits` au suivi, erreur `promo_not_with_rewards` |
| 3 | **Serveur** : devis (cadeaux, refus du code promo avec cadeaux), commande à 0 € confirmée sans paiement et envoyée en caisse, ticket de suivi |
| 4 | **Base** : migration `20261205000000_order_loyalty_rewards.sql` ; création de commande (somme réservée sous verrou), lecture (`readOrderRewards`, anciennes commandes comprises) ; tests d'intégration |
| 5 | **Fidélité** : `OrderSettlement.rewards` ; YouFID route 6 par cadeau, idempotent par cadeau ; démonstration |
| 6 | **Caisse** : une remise d'article par cadeau |
| 7 | **Application** : panier à plusieurs cadeaux (`addReward`, `removeReward`, `clearRewards`, ancien panier relu), récapitulatif (cadeaux choisis, points restants, « Retirer », commande offerte « Valider ma commande offerte »), panier et suivi (« dont 2 offerts ») |

## Mise en production

1. Migration `20261205000000_order_loyalty_rewards.sql` (recette puis production), **avant** l'API.
2. API, puis site client ; application Android à reconstruire (nouvelle version) pour le
   récapitulatif à plusieurs cadeaux. L'application 1.2.1 installée continue de fonctionner avec
   un seul cadeau (ancienne forme acceptée par le serveur).
