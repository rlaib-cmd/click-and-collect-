# Décisions d'architecture (ADR)

Une décision structurante = un fichier `NNNN-titre.md`, jamais réécrit : on en ajoute un nouveau qui remplace l'ancien.
Format : Contexte, Décision, Conséquences, Statut.

| N°                                         | Décision                                                                           | Statut   |
| ------------------------------------------ | ---------------------------------------------------------------------------------- | -------- |
| [0001](0001-monorepo-et-serveur-hono.md)   | Monorepo pnpm/Turborepo, serveur `apps/api` en Hono                                | Acceptée |
| [0002](0002-le-client-passe-par-l-api.md)  | Le client ne lit jamais la base : tout passe par `apps/api`                        | Acceptée |
| [0003](0003-acces-base-postgres-direct.md) | Le serveur accède à Postgres en direct (postgres.js), pas via supabase-js          | Acceptée |
| [0004](0004-resolution-de-l-enseigne.md)   | Résolution de l'enseigne : sous-domaine sur le web, variable de build sur mobile   | Acceptée |
| [0005](0005-back-office-auth.md) | Back-office : identité Supabase Auth, droits et données via `apps/api`, journal d'audit | Acceptée |
| [0006](0006-carte-de-demonstration.md) | Carte et caisse de démonstration en attendant l'API Splash360 | Acceptée |
| [0007](0007-apercu-sur-supabase-edge-functions.md) | Aperçu et recette : API servie par une fonction Supabase | Acceptée |
| [0008](0008-style-de-l-enseigne.md) | Style de l'enseigne : en-tête, angles, titres, motif | Acceptée |
| [0009](0009-fidelite-splash360.md) | Fidélité Splash360 : `api-loyalty`, données de test, points au paiement | Acceptée |
| [0010](0010-paiement-sur-place.md) | Paiement sur place : option par restaurant, membres du club, statut « confirmée » | Acceptée |
| [0011](0011-administration-plateforme.md) | Administration de la plateforme : bloquer, supprimer, club fidélité | Acceptée |
| [0012](0012-connexion-client-par-code.md) | Connexion du client par code SMS ou e-mail, téléphone identifiant principal | Acceptée |
| [0013](0013-email-facultatif-et-reservation-des-points.md) | E-mail facultatif à la commande, points du cadeau réservés | Acceptée |
| [0014](0014-paliers-de-cadeaux.md) | Cadeaux par paliers, produit offert au choix | Acceptée |
| [0015](0015-codes-promo.md) | Codes promo gérés au back-office | Acceptée |
| [0016](0016-studio-design.md) | Studio design : brouillon, aperçu fidèle, publication sans les stores | Acceptée |
| [0017](0017-roles-du-back-office.md) | Rôles du back-office : propriétaire, gérant, équipier ; matrice de droits unique | Acceptée |
| [0018](0018-caisse-splash360-avant-paiement.md) | Branchement réel Splash360 : la caisse accepte la commande avant le paiement | Acceptée |
| [0021](0021-fidelite-dans-le-click-and-collect.md) | Fidélité dans le click & collect : catégories par palier, cadeau sur le ticket, profil facultatif | Acceptée |
| [0022](0022-ambassadeur-complet.md) | Ambassadeur complet : compte Instagram mémorisé, photo analysée, mention, délais, historique | Acceptée |
| [0023](0023-cartes-bancaires-enregistrees.md) | Cartes bancaires enregistrées : client Stripe de la plateforme, carte clonée au paiement | Acceptée |
| [0024](0024-splash360-v2-appels-sequentiels.md) | Splash360 v2 : jeton api2, appels séquentiels par identifiant client (verrou Postgres), une minute entre deux exports des ventes, options par étapes | Acceptée |
| [0025](0025-verification-ticket-photo.md) | « Achat vérifié » : ticket identifié par son `ticket_id` (photo lue par l'IA ou QR de borne), vérifié dans l'export des ventes Splash360 (journée comptable coupée à 02:00) avant tout crédit automatique | Acceptée |
| [0026](0026-fidelite-youfid.md) | Fidélité réelle YouFID : aiguillage par enseigne, session signée HMAC, PIN jamais lu, registre local « exactement une fois » (opérations à l'issue inconnue jamais rejouées) | Acceptée |
| [0027](0027-bons-plans-a-proximite.md) | « Bons plans à proximité » : membres du club avec accord distinct, 20 zones autour des restaurants, décision et plafonds côté serveur, aucune position stockée, événements purgés à 90 jours | Acceptée |
| [0028](0028-suppression-du-compte-dans-l-application.md) | « Supprimer mon compte » dans l'application (App Store 5.1.1(v)) : même effacement qu'au back-office (cartes détachées, Ambassadeur, à proximité, sessions révoquées), journalisé ; YouFID : effacement demandé au partenaire sous 30 jours | Acceptée |
| [0029](0029-webhooks-splash360.md) | Webhooks Splash360 : signature vérifiée sur les octets reçus, 2xx immédiat et traitement en tâche de fond, dédoublonnage sur `webhook-id` (7 jours), station rattachée au restaurant par le super-administrateur, disponibilités et prix de livraison appliqués à la carte et au prix, annulation et encaissement en caisse par les chemins existants (jamais « payée » sans Stripe) | Acceptée |
| [0030](0030-promotions-de-catalogue-et-formules-a-trois-niveaux.md) | Promotions de catalogue de la caisse (`reglescatalogue`) appliquées en ligne comme en caisse (lots, moins chers d'abord, une remise par article, cadeau et code promo prioritaires), envoyées en remises d'article en pourcentage ; formules imbriquées sur trois niveaux | Acceptée |
| [0031](0031-proposition-de-design-de-l-application-client.md) | Proposition de design de l'application client : cinq onglets (Accueil, Commander, Ma carte, Commandes, Compte), police d'affichage Anton réservée aux titres d'écran et grands chiffres, primitives `components/ui/` (cartes, ticket perforé), couleurs de la seule palette | Acceptée |
| [0032](0032-consentements-rgpd-du-club.md) | Consentements RGPD du club : trois cases obligatoires (conditions, règlement, 15 ans ou plus) et offres SMS / e-mail facultatives à l'inscription, journal en ajout seul avec version et source (preuve), retrait dans « Mes préférences », anonymisé à l'effacement du compte | Acceptée |
| [0033](0033-back-office-complet.md) | Back-office complet : fiches restaurant (Splash360 crée, ferme, supprime sans commande ; l'enseigne règle nom, adresse et position GPS géocodée), historique des commandes, documents légaux en versions datées (ajout seul) enregistrées avec les consentements, ordre de la carte, codes promo modifiables (remise figée une fois utilisés), lien du tableau de bord Stripe | Acceptée |
| [0034](0034-photos-de-la-carte-allegees.md) | Photos de la carte allégées : copie des photos Splash360 (hôtes admis seulement) dans le bucket public `menu-photos` (chemin = empreinte de l'adresse), en tâche de fond à la lecture de la carte, puis adresse des transformations d'image Supabase (480 px, qualité 70, WebP, CDN) ; suivi `menu_photo_mirrors` par enseigne, interrupteur `MENU_PHOTO_MIRROR`, adresse d'origine en cas de doute | Acceptée |
| [0035](0035-visuel-d-accueil-de-l-enseigne.md) | Visuel d'accueil de l'enseigne : affiche de campagne `heroImageUrl` (https, null par défaut) dans le design, brouillon puis publication, téléversée par `POST /v1/admin/theme/hero` (PNG / JPEG / WebP, 3 Mo), retirée par `DELETE` ; dans l'application, image seule pleine largeur à ses proportions, plafonnée à 55 % de l'écran (rognée au centre), préchargée en premier | Acceptée |
| [0036](0036-plusieurs-cadeaux-par-commande.md) | Plusieurs cadeaux fidélité par commande : paliers différents ou le même plusieurs fois, un article du panier par cadeau, somme des points ≤ points disponibles, commande entièrement offerte permise (chemin « sur place » à 0 €, jamais « payée »), pas de cumul avec un code promo, un appel YouFID route 6 par cadeau ; `orders.loyalty_rewards` | Acceptée |
| [0037](0037-nettoyage-de-l-application-client.md) | Nettoyage de l'application client sans changement visible : écrans longs découpés en composants et hooks par fonctionnalité (`src/checkout`, `src/home`, `src/product`, `src/ambassador`), une seule règle des articles offerts par ligne (`src/cart/gifts.ts`, `LinePrice`), tests de rendu des composants (Vitest projet `components` : jsdom, Testing Library, react-native-web) | Acceptée |
| [0038](0038-refus-des-anciens-back-office-a-la-pre-requete.md) | Anciens back-office refusés dès la pré-requête CORS (`/v1/admin/*` sans `X-Splash360-Client` demandé → 403 sans CORS) : la requête facturée n'est jamais envoyée ; 426 affiche « nouvelle version » et un bouton de rechargement | Acceptée |
