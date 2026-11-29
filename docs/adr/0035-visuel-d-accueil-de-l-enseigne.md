# ADR 0035 — Visuel d'accueil de l'enseigne (affiche de campagne)

- Statut : acceptée (29 novembre 2026)
- Liens : ADR 0016 (studio design : brouillon, aperçu, publication ; bucket `brand-assets`),
  ADR 0031 (design de l'application client), ADR 0034 (préchargement des photos au lancement).

## Contexte

En haut de l'accueil, un bloc jaune (couleur de l'enseigne) montre le produit à la une : son nom
en très grand, son prix et sa photo. L'enseigne veut y mettre à la place une **affiche de
campagne** qu'elle fournit : image portrait (exemple reçu : JPEG 1320 × 1718, environ 400 Ko) qui
contient déjà le nom du produit et la marque.

## Décisions

- Nouveau réglage du design **`heroImageUrl`** (adresse https, ou null), dans le contrat
  `tenantThemeSchema` avec **null par défaut** : les anciennes réponses et les anciens brouillons
  restent valides, les versions installées de l'application ignorent le champ (zod retire les clés
  inconnues).
- Stockage : la version publiée vit dans les colonnes de `tenant_theme` → colonne
  `hero_image_url` (https, 2 048 caractères au plus) ajoutée par
  `20261204000000_theme_hero_image.sql`. Le brouillon (jsonb) prend la clé sans changement.
- Parcours du studio design inchangé : le visuel va au **brouillon**, l'aperçu le montre, il est
  visible des clients à la **publication** (liste des changements : `heroImageUrl`).
- Téléversement `POST /v1/admin/theme/hero` (permission `design`), sur le modèle du logo : PNG,
  JPEG ou WebP reconnus par leurs premiers octets (SVG refusé), **3 Mo au plus** (limite du corps
  de requête et de la route ; limite du bucket `brand-assets` relevée à 3 Mo par la migration),
  fichier `<enseigne>/hero-<empreinte>.<ext>` dans `brand-assets`, journal `theme.hero_upload`.
  Retrait `DELETE /v1/admin/theme/hero` : `heroImageUrl` à null dans le brouillon, journal
  `theme.hero_remove`.
- Back-office, page Design : étape « Visuel d'accueil » (vignette, ajouter / remplacer, retirer,
  conseil de format : portrait 4:5 ou 3:4, 3 Mo au plus, texte important au centre).
- Application : avec un visuel publié, le haut de l'accueil est **l'image seule**, pleine largeur
  (560 px au plus, centrée sur la couleur de l'enseigne au-delà), à ses propres proportions (lues
  au chargement, 1320/1718 en attendant), **sans titre ni prix ajoutés** ; hauteur plafonnée à
  **55 % de l'écran** pour que « Commander » reste visible sans défiler (390 × 844 : 390 × 464),
  l'image étant alors rognée en haut et en bas (`cover`, centrée). Le toucher ouvre la commande,
  comme avant. Sans visuel : produit à la une, inchangé.
- Préchargement au lancement : le visuel passe **en premier**, avant le logo ; la photo du produit
  à la une n'est plus préchargée à ce titre quand le visuel la remplace.

## Conséquences

- Une affiche plus haute que 55 % de l'écran est rognée en haut et en bas sur téléphone : le
  conseil de format le dit au back-office (texte important au centre).
- Un ancien onglet du back-office resté ouvert (version précédente) qui enregistre le brouillon
  sans ce champ le remet à null ; il suffit de recharger la page. Rien n'est publié sans
  « Publier ».
- L'affiche est servie telle que téléversée (pas de transformation d'image) : 3 Mo au plus,
  quelques centaines de Ko en pratique, gardée en cache mémoire et disque par l'application.

## Addendum du 29/11 : affiche jamais rognée, tailles selon l'écran

À la demande du propriétaire, l'affiche n'est plus rognée (`cover`) : elle est montrée **entière**
(`contain`), à pleine largeur (560 points au plus). Si elle dépasse la hauteur permise — 62 % de
l'écran, et jamais plus que l'écran moins 300 points (en-tête, bandeaux, « Commander », barre
d'onglets) — elle est réduite et centrée sur la couleur de l'enseigne. Les photos des produits
suivent la largeur de l'écran (`lib/responsive.ts` : maquette à 390 points, facteur borné entre
0,82 et 1,35, colonne de 560 points au plus).
