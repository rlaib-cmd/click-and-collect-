# ADR 0038 — Refuser les anciens back-office dès la pré-requête CORS

- Statut : Acceptée
- Date : 02/12/2026
- Contexte : incident de quota Supabase du 02/12 (audit « Rafale d'appels Splash360 Click & Collect »)

## Contexte

Un onglet du back-office de recette resté sur une version antérieure au correctif du 25/11
(ni contrôle des lectures, ni en-tête de version) a interrogé l'API en boucle : 20,2 millions
d'appels hors OPTIONS du 22/11 au 01/12, 99,4 % de l'organisation Supabase. Le forfait Pro
(2 millions d'invocations par mois, plafond de dépenses activé) a été dépassé et Supabase a
restreint toute l'organisation, production comprise (HTTP 402).

La parade du 25/11 (`client_outdated`, HTTP 426 après une attente) ne s'applique qu'une fois la
fonction exécutée : chaque requête refusée reste une invocation facturée (environ 220 000 par jour
du 29/11 au 01/12). Le serveur ne peut pas arrêter un code déjà chargé dans un onglet.

Supabase ne facture pas les pré-requêtes OPTIONS. Toutes les requêtes du back-office portent
`Authorization` : le navigateur envoie une pré-requête avant chacune, avec la liste des en-têtes
demandés (`Access-Control-Request-Headers`). Le back-office actuel y annonce `X-Splash360-Client`.

## Décision

Sur `/v1/admin/*`, une pré-requête dont `Access-Control-Request-Headers` ne contient pas
`x-splash360-client` reçoit **403 sans en-têtes CORS**. Le navigateur n'envoie alors jamais la
vraie requête : un ancien onglet ne coûte plus que des OPTIONS, non facturées. Les routes de
l'application client (`/v1/tenants/*`) ne sont pas concernées.

Le contrôle de la valeur (`back-office-2`) reste sur la requête elle-même (426) : une version
future du back-office passe la pré-requête et reçoit 426 si elle n'est pas la bonne. Côté
back-office, une réponse 426 suspend les lectures (comme toute erreur depuis le 25/11) et affiche
« nouvelle version en ligne » avec un bouton de rechargement.

## Conséquences

- Vérifié dans un navigateur réel : ancien client, seule la pré-requête arrive (403), aucun GET ;
  client actuel, pré-requête 204 puis GET.
- Les pré-requêtes en cache chez le navigateur (`max-age` 600 s) peuvent encore laisser passer un
  ancien onglet pendant au plus 10 minutes après le déploiement.
- Un ancien onglet continue d'émettre des pré-requêtes (non facturées) tant qu'il reste ouvert :
  il faut toujours le fermer.
- Recommandations hors code (décision du propriétaire) : projet de recette dans une organisation
  Supabase séparée (son quota ne coupe plus la production) ; plafond de dépenses à revoir ;
  surveillance externe de `/health` toutes les 10 s sur chaque projet (environ 260 000 appels par
  mois et par projet) à espacer ; alerte sur le débit d'appels hors OPTIONS par projet.
