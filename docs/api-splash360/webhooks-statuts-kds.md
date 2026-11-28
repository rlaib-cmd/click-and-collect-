# Statuts du KDS : extension demandée à Splash360

Date : 29/11/2026 · Statut : **proposée à Splash360**, déjà acceptée par notre serveur
(ADR 0029, complément du 29/11).

## Pourquoi

Le client suit sa commande dans l'application : « Commande envoyée → Acceptée → En préparation →
Prête à retirer → Récupérée ». Aujourd'hui, Splash360 ne nous envoie rien après la confirmation
de la commande (réponse du 26/11), sauf l'encaissement et l'annulation (§8.4 du guide des
webhooks). Les étapes de préparation sont connues de la caisse et du KDS : il suffit de nous les
envoyer.

## Ce que nous demandons

Sur **la même URL que les commandes** (`…/webhooks/splash360/orders/<client id de la station>`),
même signature (Standard Webhooks), même corps que §8.4, avec de nouvelles valeurs de `status` :

| `status` | Quand | Effet dans l'application |
|---|---|---|
| `accepted` | la commande est acceptée en caisse ou au KDS | « Acceptée par le restaurant » |
| `preparing` | la préparation commence au KDS | « En préparation » |
| `ready` | la commande est prête (bump au KDS) | « Prête à retirer », notification au client |
| `out_for_delivery` | la commande part en livraison | « En livraison » |
| `picked_up` | la commande est remise au client | « Récupérée » (commande payée en ligne) |
| `paid` | inchangé : encaissée en caisse | commande à payer sur place → « Récupérée », points acquis |
| `cancelled` | inchangé : annulée en caisse | annulée, remboursée si payée en ligne |

Exemple :

```json
{
  "order_id": "6a1f0c2e-8b3d-4f5a-9c7e-1d2b3a4c5d6e",
  "status": "ready",
  "amount": 23.4,
  "occurred_at": "2026-11-29T12:41:08+01:00",
  "reason": null
}
```

## Règles de notre côté

- Une étape peut être sautée (`ready` sans `preparing`) ; une étape plus ancienne arrivée en retard
  est ignorée (jamais de retour en arrière).
- `picked_up` ne termine pas une commande **à payer sur place** : elle se termine à l'encaissement
  (`paid`), qui fait acquérir les points du club.
- Chaque statut est traité une seule fois par commande (rejeu sans effet), et noté dans
  l'historique de la commande (auteur « caisse »).
- Un statut inconnu rend le corps illisible : réponse 2xx, appel noté en échec au back-office.

## En attendant

L'équipe du restaurant fait avancer la commande depuis le back-office (Commandes → statut).
