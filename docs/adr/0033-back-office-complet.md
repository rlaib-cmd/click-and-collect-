# ADR 0033 — Back-office complet : fiches restaurant, historique, documents légaux versionnés

- Statut : acceptée (28 novembre 2026, lot 27 « Back-office complet », accord du propriétaire)
- Liens : ADR 0005 (authentification du back-office), ADR 0011 (administration plateforme),
  ADR 0015 (codes promo), ADR 0016 (studio design), ADR 0017 (rôles), ADR 0027 (bons plans à
  proximité), ADR 0032 (consentements RGPD).

## Contexte

Un audit du back-office a relevé des manques qui obligeaient à passer par SQL ou par Splash360 :
restaurants créés seulement par `seed.sql`, aucun historique des commandes passées, un seul champ
libre pour les textes légaux (règlement du club et politique de confidentialité restés en texte
d'attente, versions des documents en constantes), pas d'ordre de la carte, codes promo ni
modifiables ni supprimables, nom et identifiant Splash360 d'une enseigne figés, pas de filtre par
restaurant au tableau de bord, pas d'accès au tableau de bord Stripe du restaurant.

## Décisions

### Fiches restaurant (page « Restaurants »)

- **Splash360 (`platform`)** crée un restaurant pour l'enseigne choisie (« voir comme le client ») :
  nom, adresse, code postal, ville, latitude et longitude, identifiant Splash360, statut. Il modifie
  tout, ferme (`closed` : le restaurant disparaît de l'application, ses commandes restent) et
  rouvre ; il **supprime** seulement un restaurant **sans commande** (même règle que l'enseigne :
  les commandes restent pour la comptabilité, on ferme alors). La suppression emporte ses réglages,
  horaires, zones et les comptes d'équipe rattachés à ce restaurant (cascade existante).
- **L'enseigne (`restaurants.settings`, propriétaire et gérant)** modifie le nom, l'adresse et la
  position de ses restaurants, jamais l'identifiant Splash360 (il relie le restaurant à sa carte et
  à sa caisse) ni le statut fermé. Règle unique : `canEditRestaurantField` dans
  `packages/core/src/permissions.ts`, appliquée par l'API champ par champ (403 sinon). Le gérant a
  le même droit que le propriétaire : il règle déjà horaires, zones et frais du restaurant.
- Pas de migration : la table `restaurants` avait déjà toutes les colonnes (le fuseau horaire est
  dans `restaurant_settings`, inchangé). Un restaurant créé reçoit des réglages par défaut
  (retrait seul, 20 minutes) pour que la page « Horaires et commande » s'ouvre aussitôt.
- **Position GPS** : bouton « Trouver la position depuis l'adresse » qui appelle
  `GET /v1/admin/geocode` (géocodeur du serveur, Base Adresse Nationale, déjà utilisé par
  l'application) ; plusieurs résultats : l'utilisateur choisit ; saisie manuelle possible, bornes
  contrôlées (−90 à 90, −180 à 180), latitude et longitude vont ensemble, lien de contrôle
  OpenStreetMap. « Autour de moi », zones de livraison par rayon et bons plans à proximité lisent
  les colonnes à chaque requête : aucune mémoire côté serveur ; seul le cache HTTP public de la
  liste des restaurants (60 s) retarde l'affichage dans l'application. Changer l'identifiant
  Splash360 vide le cache de la carte du restaurant.
- Chaque création, modification (avant et après de chaque champ), fermeture, réouverture et
  suppression est journalisée (`restaurant.*`).

### Historique des commandes

`GET /v1/admin/orders` garde son comportement (tableau en cours, par heure prévue, 200 au plus) et
accepte `sort=recent` (plus récentes d'abord, pages de 50, `hasMore`), `q` (numéro exact, nom,
e-mail, téléphone — chiffres seuls, sans le 0 initial, pour retrouver « 06… » comme « +33 6… »),
`from`/`to` (jours à l'heure de Paris). Onglet « Historique » de la page Commandes ; le détail est
le même volet que le tableau, donc le remboursement (droit `orders.refund`) marche aussi pour une
commande remise. L'équipier reste limité à son restaurant ; l'enseigne à ses commandes.

### Documents légaux versionnés

- Table `legal_document_versions` (ajout seul, RLS sans politique, serveur seulement) : une ligne
  par version publiée de chaque document (`terms`, `loyalty_rules`, `privacy`) avec son texte,
  sa date et l'e-mail de qui l'a publiée. La version enregistrée avec un consentement retrouve
  donc toujours le texte accepté (preuve, article 7.1).
- **Version = date de publication** `AAAA-MM-JJ` (heure de Paris), puis `AAAA-MM-JJ.2`, `.3` le
  même jour (`nextDocumentVersion`, core). Une première publication le jour même de la version du
  texte d'attente reçoit `.2` : jamais deux textes sous la même version. Republier un texte
  identique ne crée rien.
- Page « Documents légaux » (droit `design`, comme le studio) ; l'ancien champ du studio est
  remplacé par un lien. Splash360 ne rédige aucun texte : tant que rien n'est publié,
  l'application garde les textes d'attente (« … sera affiché ici ») et les versions constantes de
  `consents.ts` (`DEFAULT_DOCUMENT_VERSIONS`), et c'est cette version qui est enregistrée.
- À l'inscription au club, `signupConsentRecords` reçoit les versions publiées
  (`consentVersions`) ; la case « 15 ans ou plus » et les offres gardent la version de leur
  formulation (constantes).
- **Compatibilité** : `GET /v1/tenants/:s/legal` garde `text` (conditions générales, lu par les
  versions installées) et ajoute `documents` (trois documents, version et texte). Publier les
  conditions générales met aussi à jour `tenants.legal_text`. `GET/PUT /v1/admin/legal` restent
  (le `PUT` publie une version des conditions générales).

### Carte

L'ordre des catégories et des produits se règle par boutons monter/descendre ; à chaque
déplacement, tout le groupe reçoit un rang (les rangs de Splash360 ne se mélangent pas aux
nôtres). Un `position` ou un `featured` absent d'une écriture garde la valeur enregistrée :
masquer un produit n'efface plus son rang. **Ordre et mise en avant** sur l'accueil exigent
`menu.manage` ; la pause reste à `menu.pause` (l'équipier peut masquer, pas réordonner : un rang ou
une mise en avant différents de ceux enregistrés sont refusés en 403). L'aperçu du back-office
suit l'ordre réglé.

### Codes promo

Le code lui-même ne change jamais (les clients l'ont reçu). **Tant qu'il n'a servi à aucune
commande**, tout se modifie et il peut être supprimé. **Une fois utilisé**, le type et la valeur
de la remise sont figés (les commandes passées l'ont appliquée telle quelle ; un client doit
retrouver la même remise), dates, minimum et utilisations max. restent modifiables, ce dernier
jamais sous les utilisations faites ; il ne peut plus qu'être désactivé
(`promoEditProblem`, `canDeletePromo`). Le contrôle est refait de façon atomique en base.
La limite « une fois par client » reste fixe (contrainte unique de `promo_redemptions`) : la
rendre réglable demanderait une migration et un changement de règle, hors de ce lot.

### Enseignes, tableau de bord, Stripe, nettoyage

- Splash360 modifie le nom et l'identifiant Splash360 d'une enseigne (identifiant unique ;
  confirmation, car fidélité et caisse le lisent).
- Tableau de bord : filtre par restaurant (l'API l'acceptait déjà).
- Tableau de bord Stripe : `PaymentGateway.createDashboardLink`. Les comptes sont créés avec
  `controller.stripe_dashboard.type = 'full'` : le restaurant se connecte lui-même à
  `dashboard.stripe.com` (Stripe : les Login Links n'existent que pour le tableau de bord
  Express). Si un compte a le tableau de bord Express, `accounts.createLoginLink` donne un lien à
  usage unique ; sans tableau de bord, refus. Droit `payments`, journalisé. Le faux Stripe des
  tests répond comme un compte Express.
- `GET/PUT /v1/admin/theme` (publication directe) retirées : plus aucun client ne les appelait
  (studio : brouillon puis publication, ADR 0016).
- « Tester les accès Splash360 du serveur » : le test vérifie les identifiants posés sur le
  serveur, le même pour tous les restaurants ; le libellé ne laisse plus croire qu'il teste la
  caisse du restaurant.

## Conséquences

- Plus besoin de SQL pour ouvrir un restaurant ; `docs/mise-en-production.md` décrit l'écran.
- Les consentements pointent vers un texte précis et daté de l'enseigne dès qu'elle publie.
- À décider par le propriétaire : limite d'utilisation par client réglable ; publication des
  documents légaux réservée au propriétaire plutôt qu'au gérant (aujourd'hui droit `design`).
