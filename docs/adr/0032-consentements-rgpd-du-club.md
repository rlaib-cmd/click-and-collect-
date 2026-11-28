# ADR 0032 — Consentements RGPD du club : cases à l'inscription, journal en ajout seul, préférences

- Statut : acceptée (29 novembre 2026)
- Liens : ADR 0002 (le client passe par l'API), ADR 0012 (connexion par code), ADR 0017 (droits du
  back-office), ADR 0026 (fidélité YouFID), ADR 0027 (accord « à proximité »), ADR 0028
  (« Supprimer mon compte »).

## Contexte

L'inscription au club n'avait qu'une case « J'accepte le règlement du club et les conditions
générales », sans trace côté serveur. Une application française de click and collect avec
fidélité doit, selon le RGPD et les recommandations de la CNIL :

- faire accepter séparément les documents contractuels, sans case pré-cochée ;
- informer sur le traitement des données (article 13) au moment de la collecte ;
- recueillir l'âge du consentement numérique (15 ans en France, loi Informatique et libertés,
  article 45) ;
- demander les offres commerciales par un accord libre, spécifique (un canal par case), jamais
  lié aux conditions (article 7.4 ; L34-5 du code des postes pour SMS et e-mail) ;
- **prouver** chaque consentement (article 7.1) et permettre de le **retirer aussi simplement**
  qu'il a été donné (article 7.3).

Les documents juridiques eux-mêmes (conditions générales, règlement du programme, politique de
confidentialité) seront rédigés plus tard.

## Décisions

### À l'inscription (application)

Écran « Bienvenue au club ! » (connexion par code) et formulaire d'adhésion de recette :

- **Obligatoires**, décochées au départ, bouton « Créer mon compte » inactif tant qu'il en
  manque une :
  - « J'accepte les conditions générales d'utilisation et de vente » + lien « Lire » ;
  - « J'accepte le règlement du programme de fidélité » + lien « Lire » ;
  - « J'ai 15 ans ou plus » (case à part : la déclaration reste explicite).
- **Information** (pas une case) : « Tes données sont traitées par {enseigne} pour gérer ton
  compte, tes commandes et ta fidélité. Tu peux y accéder, les rectifier ou les supprimer à tout
  moment depuis ton compte. » + lien vers la politique de confidentialité.
- **Facultatives**, décochées, une par canal, sous l'intitulé « Facultatif » : offres et
  promotions de {enseigne} par SMS, par e-mail. Les notifications push gardent l'autorisation du
  système (et l'accord distinct « à proximité », ADR 0027) : pas de case.
- Cases accessibles (`accessibilityRole="checkbox"`, état coché annoncé), zone tactile ≥ 44 points ;
  textes dans `@splash360/i18n` (`messages.consents`).
- Les liens ouvrent « Informations légales » (`/legal?section=cgu|fidelite|confidentialite`), qui
  défile jusqu'à la section. Les sections « Règlement du programme de fidélité » et « Politique de
  confidentialité » affichent un texte d'attente neutre, **à compléter** ; chacune porte sa
  version (« Version du 29/11/2026 »).

### Versions des documents

Une constante par document dans `@splash360/core` (`consents.ts`) : `TERMS_VERSION`,
`LOYALTY_RULES_VERSION`, `PRIVACY_POLICY_VERSION`, `MARKETING_CONSENT_VERSION` (formulation des
cases d'offres), toutes au `2026-11-29`. Modifier un document = nouvelle date ; les lignes déjà
journalisées gardent leur version. Une future demande de ré-acceptation pourra comparer la version
acceptée à la version en vigueur (non construit).

### Contrat (`@splash360/contracts`)

`POST …/loyalty/join` et `POST …/loyalty/otp/verify` (création de compte) acceptent, en plus de
`acceptedTerms: true` : `acceptedLoyaltyRules`, `ageConfirmed`, `marketingSms`, `marketingEmail`
(booléens facultatifs). Règle (zod, `superRefine`) :

- `acceptedTerms` doit valoir `true` (inchangé) ;
- dès qu'un des nouveaux champs est présent (formulaire actuel), `acceptedLoyaltyRules` et
  `ageConfirmed` doivent valoir `true`, sinon 400 et aucun compte n'est créé ;
- **compatibilité** : `acceptedTerms: true` seul (applications déjà installées) reste accepté.

### Preuve : journal `loyalty_member_consents`

Migration `20261201000000_loyalty_member_consents.sql`. Une ligne par choix : `tenant_id`,
`member_id` (UUID de démonstration ou `usr_id` YouFID), `kind` (`terms`, `loyalty_rules`, `age`,
`privacy_notice`, `marketing_sms`, `marketing_email`), `granted`, `document_version`, `source`
(`signup`, `signup_legacy`, `account`, `checkout`), `recorded_at`.

- **Ajout seul** : un déclencheur refuse toute modification, sauf l'anonymisation de l'effacement
  (voir plus bas). L'historique prouve chaque accord et chaque retrait.
- **État actuel** = dernière ligne de chaque type (`distinct on`, index
  `(tenant_id, member_id, kind, recorded_at desc)`) ; sans ligne, les offres valent « non ».
- RLS active sans politique (serveur uniquement), comme les autres tables du club ; test pgTAP
  `supabase/tests/loyalty_member_consents_test.sql`.
- À l'inscription (`signupConsentRecords`) : six lignes (`privacy_notice` = information affichée,
  preuve de l'article 13), offres non cochées enregistrées à `false`. Ancienne application :
  source `signup_legacy`, conditions **et** règlement acceptés (l'ancienne case disait « règlement
  du club et conditions générales »), offres à `false`, ni âge ni information (non affichés).
- Écriture après la création du compte (l'identifiant n'existe pas avant). La connexion d'un
  compte existant n'écrit rien.
- Stockage indépendant du fournisseur de fidélité : même table pour la démonstration et YouFID.

### Retrait : « Mes préférences »

- Compte → « Mes préférences » : deux interrupteurs (offres par SMS, par e-mail), un appui suffit
  pour retirer ou donner l'accord. Lecture seule : date d'acceptation des conditions générales et
  du règlement, liens vers les trois documents. Compte sans trace (créé avant ce lot) : « Date
  d'acceptation non enregistrée ».
- API (jeton de membre obligatoire, `Cache-Control: no-store`) :
  - `GET …/loyalty/me/consents` → `memberConsentsSchema` ;
  - `PATCH …/loyalty/me/consents` `{ marketingSms?, marketingEmail? }` (au moins un, aucun autre
    champ) → seules les valeurs qui changent ajoutent une ligne, source `account` ; même plafond
    par adresse que la connexion au club. Compte effacé : 401.
  - Sans journal configuré (`memberConsents` absent) : 404, l'inscription reste possible.

### Back-office

`GET /v1/admin/loyalty/members` ajoute `consents` (`marketingSms`, `marketingEmail`,
`termsAcceptedAt`) pour les rôles qui ont aussi le droit `customers` (fichier clients), `null`
sinon. La page « Fidélité et cadeaux » affiche alors trois colonnes : Offres SMS, Offres e-mail,
Conditions acceptées le. Le fichier clients des commandes (`customers.marketing_consent`) est
inchangé.

### Effacement du compte (ADR 0028)

`eraseLoyaltyMember` anonymise les lignes du membre (`member_id` → `_efface_`, même marque que les
participations Ambassadeur) avant l'effacement du compte ; le journal `loyalty.member.delete`
compte `consentsAnonymised`. On garde ainsi, sans personne derrière, la trace des versions
acceptées et des dates (statistiques, défense de l'enseigne) ; la table ne contient ni nom, ni
téléphone, ni e-mail, ni adresse IP. Retrouver le membre à partir de ces lignes n'est plus possible.

### Hors périmètre

- **YouFID** : aucun appel à la route 11 (accord SMS) ; la question de la synchronisation et de
  l'émetteur des SMS promotionnels est posée (`questions-en-attente.md`, Y21).
- **Commande** : la case « J'accepte de recevoir les offres de l'enseigne » du paiement reste
  attachée au client de la commande (`customers.marketing_consent`, sans canal) ; la source
  `checkout` est prévue dans la table mais rien n'y est écrit (question C3).
- Pas de demande de ré-acceptation quand une version change, ni de rattrapage des comptes créés
  avant ce lot.

## Conséquences

- Une migration à appliquer avant le déploiement de l'API ; aucune variable nouvelle.
- Les applications installées continuent de fonctionner (case unique journalisée
  `signup_legacy`) ; la nouvelle version de l'application est nécessaire pour les nouvelles cases.
- Les envois promotionnels (quand ils existeront) devront lire l'état actuel du journal, canal par
  canal.
