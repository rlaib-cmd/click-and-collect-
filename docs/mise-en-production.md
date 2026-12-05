# Mise en production

Guide d'exploitation de Splash360 Commande. À tenir à jour à chaque changement d'infrastructure.

## Vue d'ensemble

| Composant | Contenu | Hébergement recommandé |
|---|---|---|
| `apps/api` | API Node (Hono) : commandes, paiement, webhooks, caisse, back-office | Conteneur en région UE (Scaleway Serverless Containers, Fly.io `cdg`, Clever Cloud) — image `apps/api/Dockerfile` |
| Base | Postgres Supabase (région UE), sauvegardes et restauration à un instant (PITR) | Supabase, projet par environnement |
| `apps/admin` | Back-office Next.js | Vercel (région `cdg1`) ou conteneur |
| `apps/mobile` (web) | Export statique Expo, une seule build pour toutes les enseignes | Hébergement statique avec domaine joker `*.<domaine>` (Cloudflare Pages, Netlify) |
| `apps/mobile` (iOS/Android) | Une application par enseigne (ADR 0004) | EAS Build / Submit / Update |

## Environnements

Trois environnements : développement, recette, production. Chacun a sa base Supabase, ses clés Stripe (mode test hors production), son secret de jetons et son accès à l'API Splash360. Aucune donnée de production en recette.

### Variables de l'API (`apps/api/.env.example`)

| Variable | Obligatoire | Rôle |
|---|---|---|
| `DATABASE_URL` | oui | Postgres (rôle serveur, pooler Supabase en mode transaction) |
| `ORDER_TOKEN_SECRET` | oui | Dérivation des jetons de suivi (`openssl rand -base64 48`) ; le changer invalide les liens de suivi en cours |
| `CORS_ORIGINS` | oui en prod | Origines web autorisées (`https://*.domaine` n'est pas accepté : lister ou passer par un proxy) |
| `TRUST_PROXY` | selon hébergeur | `1` derrière le proxy de l'hébergeur (limitation de débit par IP réelle) |
| `STRIPE_SECRET_KEY`, `STRIPE_PUBLISHABLE_KEY`, `STRIPE_WEBHOOK_SECRET` | pour encaisser | Compte plateforme Stripe Connect ; webhook Connect sur `/v1/webhooks/stripe` |
| `STRIPE_PAYMENT_DOMAINS` | pour Apple Pay / Google Pay web | Domaines de l'app web (séparés par des virgules, sans https), déclarés chez Stripe pour chaque restaurant à son inscription |
| `SUPABASE_JWKS_URL` | pour le back-office | `https://<projet>.supabase.co/auth/v1/.well-known/jwks.json` |
| `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` | pour inviter | Invitations des comptes du back-office (lien « Choisir mon mot de passe ») ; clé de service côté serveur uniquement |
| `SPLASH360_CLIENT_ID`, `SPLASH360_CLIENT_SECRET` | pour la vraie caisse | Accès OAuth2 à l'API Click & Collect Splash360 (ADR 0018) ; sans eux, carte et caisse de démonstration. À poser en secret du serveur uniquement |
| `MENU_PHOTO_MIRROR` | non | Photos de la carte copiées dans le bucket `menu-photos` et servies allégées (ADR 0034) : `0` coupe (effet immédiat, sans redéploiement sur Edge), `1` force ; absent = actif en recette et en production si `SUPABASE_URL` et `SUPABASE_SERVICE_ROLE_KEY` sont là |
| `SPLASH360_API_URL` | non | `https://api.splash360.fr` par défaut |
| `SPLASH360_TOKEN_URL`, `SPLASH360_SCOPE`, `SPLASH360_MENU_PATH` | non | Jeton `https://api2.splash360.fr/oauth/v2/token`, portée `user`, carte `/api/export/v2/menus` par défaut (ADR 0024) |
| `SPLASH360_ORDERS_API_URL` | non | Export des ventes, `https://api2.splash360.fr` par défaut |
| `SPLASH360_ORDERS_CLIENT_ID`, `SPLASH360_ORDERS_CLIENT_SECRET` | non | Identifiants dédiés à l'export des ventes, si Splash360 en fournit d'autres (les deux ou aucun). Secrets du serveur |
| `SPLASH360_FEE_VAT_RATE` | non | Taux de TVA des frais transmis à la caisse (0,2 par défaut, à confirmer avec Splash360) |
| `SPLASH360_WEBHOOK_SECRETS` | pour les webhooks Splash360 | Secrets de signature `whsec_…` donnés par Splash360, séparés par des virgules (un par URL, plus l'ancien pendant un changement de secret) ; absent : webhooks refusés (503). Secret du serveur et de la fonction Edge, jamais journalisé (lot 23, ADR 0029) |
| `POS_READY_TIMEOUT_SECONDS`, `POS_CONFIRM_TIMEOUT_SECONDS` | non | Attente de la caisse avant paiement (60 s) et de sa confirmation après paiement (300 s, puis remboursement automatique) |
| `POS_WEBHOOK_SECRET` | pour la caisse | Secret partagé avec Splash360 (retour des statuts) |
| `GEOCODER_URL` | non | Géocodeur au format API Adresse (Géoplateforme par défaut) |
| `SENTRY_DSN`, `SENTRY_ENVIRONMENT` | recommandé | Remontée des erreurs |
| `EXPO_ACCESS_TOKEN` | non | Notifications push (sécurité renforcée Expo) |
| `ADMIN_URL` | oui | URL du back-office (retours d'inscription Stripe) |
| `YOUFID_ACCOUNTS` | pour la fidélité réelle | Fidélité YouFID (lot 21, ADR 0026) : JSON `{"<sous-domaine>": {"login": "…", "password": "…"}}` ; secret du serveur (et de la fonction Edge), jamais journalisé, validé au démarrage. Enseignes absentes : fidélité de `LOYALTY` |
| `YOUFID_BASE_URL` | non | `https://api-loyalty.splash360.fr/dev/service/` par défaut (URL confirmée par Splash360 le 25/11, production comprise) |
| `YOUFID_DEVICE_ID` | non | Appareil déclaré à YouFID (clé de session propre) ; défaut `splash360-commande-<APP_ENV>` |
| `LOYALTY_OTP` | oui | `1` : connexion du client par code SMS ou e-mail (ADR 0012) |
| `APP_ENV` | oui en prod | `production` : aucune aide de test (code renvoyé, connexion par e-mail sans code) |
| `OTP_DEBUG_ECHO` | recette seulement | `1` : code de connexion renvoyé à l'écran tant qu'aucun prestataire n'envoie |

### Back-office (`apps/admin`)

`NEXT_PUBLIC_API_URL`, `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `NEXT_PUBLIC_CLIENT_APP_URL` (adresse web de l'application client, pour le lien d'aperçu du studio design, lot 12). Ne **jamais** définir `ADMIN_DEV_LOGIN` hors développement (la route est de toute façon désactivée en production), ni `NEXT_PUBLIC_SHOW_TEST_ACCOUNTS` (panneau « Comptes de test » de la page de connexion, recette uniquement, lot 13).

### Application (`apps/mobile`)

`EXPO_PUBLIC_API_URL`, et pour un build d'enseigne `BRAND` + `EXPO_PUBLIC_TENANT` (fixés par les profils `eas.json`).

## Production retenue : Fly.io + Supabase + Brevo

1. **Supabase** : projet `splash360-commande-prod` (région Paris `eu-west-3`, organisation Splash 360).
2. **Fly.io** : `flyctl launch --no-deploy --copy-config` (application `splash360-commande-api`, région `cdg`, fichier `fly.toml`),
   puis `fly secrets set DATABASE_URL=… ORDER_TOKEN_SECRET=… SUPABASE_JWKS_URL=… ADMIN_URL=… CORS_ORIGINS=…`
   (et plus tard `STRIPE_*`, `POS_WEBHOOK_SECRET`, `BREVO_API_KEY`, `EMAIL_SENDER`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`).
3. **GitHub** (Settings → Environments → `production`) : secrets `FLY_API_TOKEN`, `SUPABASE_ACCESS_TOKEN`,
   `SUPABASE_DB_PASSWORD`, `SUPABASE_PROJECT_REF`. Déploiement : onglet Actions → « Déploiement production » → Run
   (migrations puis API, vérification `/ready`).
4. **Brevo** : domaine d'envoi authentifié (SPF, DKIM), adresse d'expédition vérifiée, clé API transactionnelle
   (`BREVO_API_KEY`, `EMAIL_SENDER`, `EMAIL_SENDER_NAME`). Sans clé, les e-mails sont seulement journalisés.
   **SMS de connexion** (ADR 0012) : activer les SMS transactionnels sur le compte Brevo et acheter des
   crédits (la même clé API sert) ; l'expéditeur affiché est le nom de l'enseigne (11 caractères).
   Prévoir une alerte de crédit bas dans Brevo : sans crédit, plus aucun client ne peut se connecter par SMS
   (le code par e-mail reste possible).
5. **Invitations du back-office** (Supabase → Authentication) : l'expéditeur intégré de Supabase est
   limité à quelques e-mails par heure ; brancher **Brevo en SMTP personnalisé** (Authentication → Emails →
   SMTP Settings : `smtp-relay.brevo.com`, port 587, identifiant et clé SMTP Brevo, expéditeur vérifié).
   Dans URL Configuration, ajouter l'URL `https://<back-office>/mot-de-passe/` aux redirections autorisées
   et traduire les modèles « Invite user » et « Reset password » en français.
6. **Application** : profil `<enseigne>-production` (API `https://azenkeuuejwwtbudvwqt.supabase.co/functions/v1/api`, version 1.1.0 depuis le 26/11), Google Play :
   [`stores/google-play.md`](stores/google-play.md).

## Base de données

1. Créer le projet Supabase (région UE), activer PITR en production.
2. `supabase link --project-ref <ref>` puis `supabase db push` (migrations versionnées de `supabase/migrations/`). Jamais `seed.sql` en production.
3. Créer le premier super-administrateur : `insert into staff_users (email, role) values ('...', 'super_admin');` puis l'inviter dans Supabase Auth (Authentication → Users → Invite). Les administrateurs d'enseigne sont ensuite invités automatiquement depuis le back-office.

## Stripe

1. Compte plateforme, Connect activé, profil de plateforme complété.
2. Webhook **Connect** → `https://api.<domaine>/v1/webhooks/stripe` : `payment_intent.succeeded`, `payment_intent.payment_failed`, `account.updated`.
3. Apple Pay web : vérifier le domaine `*.<domaine>` chez Stripe ; Apple Pay iOS : identifiant marchand par enseigne (`brands/<enseigne>.json`).
4. Chaque restaurant s'inscrit depuis le back-office (page Paiement).

## Applications mobiles

1. `eas init` (une fois) pour lier le projet Expo ; renseigner le `projectId` (notifications push).
2. Par enseigne : `brands/<enseigne>.json`, profils `<enseigne>-preview` et `<enseigne>-production` dans `eas.json`.
3. `eas build --profile <enseigne>-production --platform all` puis `eas submit`.
4. Correctifs JavaScript sans passer par les stores : `eas update --channel production`.

## Web

`EXPO_PUBLIC_API_URL=https://api.<domaine> pnpm --filter mobile exec expo export --platform web`, puis publier `apps/mobile/dist` sur l'hébergement statique avec le domaine joker. L'enseigne est lue dans le sous-domaine.

## Exploitation

- **Sondes** : `/health` (processus vivant), `/ready` (base joignable) — utilisée par le `HEALTHCHECK` de l'image.
- **Journaux** : JSON sur une ligne, `requestId` sur chaque requête (en-tête `X-Request-Id` renvoyé au client), sans données personnelles ni paramètres de requête.
- **Alertes à brancher** : erreurs Sentry ; taux de réponses 5xx ; webhooks Stripe en échec (tableau de bord Stripe) ; envois à la caisse abandonnés (affichés au back-office, à remonter aussi en alerte).
- **Tâches de fond** (dans l'API) : expiration des commandes non payées (toutes les minutes), envois à la caisse (toutes les 15 s). Sûres avec plusieurs instances.
- **Limitation de débit** : par instance ; au-delà de 2–3 instances, passer à un stockage partagé (Redis).

## Mise en production d'une version

1. CI verte sur la branche principale (lint, types, tests, base, builds, image Docker).
2. `supabase db push` sur la recette, puis déploiement de l'API et du back-office en recette ; parcours complet en mode test Stripe.
3. Même séquence en production : migrations d'abord (toujours rétrocompatibles), puis API, puis back-office et web, puis `eas update`.

## Studio design (lot 12)

- Logos téléversés : bucket public `brand-assets` de Supabase Storage, créé par la migration
  `20261123050000_theme_draft.sql` (2 Mo, PNG/JPEG/WebP). L'API écrit avec `SUPABASE_URL` et
  `SUPABASE_SERVICE_ROLE_KEY` (serveur seulement) ; sans eux, le téléversement répond 503 et seul le
  champ « adresse du logo » sert.
- Le design publié arrive dans les applications au prochain chargement (configuration publique en
  cache 60 secondes). Icône, nom et écran de démarrage : nouvelle version sur les stores.

## Relance périodique de la caisse Splash360 (lot 14)

Le suivi des commandes en caisse (attente de « ready », puis de « verified ») avance à chaque requête reçue
par l'API, au plus toutes les 10 s. Sans trafic (la nuit, commande sur place que personne ne suit), il faut
une relance planifiée, à poser une fois par environnement (SQL Editor de Supabase) :

```sql
create extension if not exists pg_cron;
create extension if not exists pg_net;
select cron.schedule('relance-caisse-splash360', '10 seconds',
  $$select net.http_get('https://<projet>.supabase.co/functions/v1/api/health')$$);
```

Pour l'arrêter : `select cron.unschedule('relance-caisse-splash360');`

Installée en recette le 25/11. Coût : 8 640 appels de la fonction par jour (environ 260 000 par
mois, sur 2 millions inclus dans l'offre Pro). L'historique de pg_cron garde une ligne par passage :
à purger chaque nuit (installé en recette le 25/11, à 3h17 UTC) :

```sql
select cron.schedule('nettoyage-historique-cron', '17 3 * * *',
  $$delete from cron.job_run_details where end_time < now() - interval '2 days'$$);
```

## Mise en ligne : liste complète (état au 26/11)

Tout ce qui suit est **prêt et vérifié en recette** (`yfrvtrebukdbxnuqhlfy`). **Fait le 26/11** en
production (`azenkeuuejwwtbudvwqt`) : les 11 migrations de l'étape 1 (34 au total, RLS active sur
les 35 tables) et la fonction `api` à jour (version 4, `GET /health` → 200).
Ordre à respecter : migrations → secrets → fonction `api` → données → applications.

**1. Migrations à appliquer en production** (dans l'ordre, chacune dans une transaction, avant la
fonction `api` qui les utilise) :

| Fichier | Sujet |
|---|---|
| `20261125040000_ambassador_ticket_qr.sql` | QR du ticket (ambassadeur) |
| `20261125050000_staff_multi_tenant.sql` | Équipe sur plusieurs enseignes (audit, ADR 0020) |
| `20261125060000_loyalty_member_sessions.sql` | Sessions membres (90 jours, révocables) |
| `20261125070000_ambassador_flow.sql` | Ambassadeur complet (lot 17) |
| `20261125071600_loyalty_rewards_profile.sql` | Cadeaux par catégorie, profil (lot 16) |
| `20261125080000_stripe_customers.sql` | Cartes enregistrées (lot 18) |
| `20261125090000_splash360_call_slots.sql` | Appels Splash360 séquentiels (lot 19) |
| `20261125100000_ambassador_ticket_photo.sql` | Ticket photographié, copie des ventes (lot 20) |
| `20261125110000_ambassador_ticket_id.sql` | Ticket identifié par `ticket_id` (lot 20) |
| `20261125120000_pos_sales_page_zero.sql` | Export des ventes paginé à partir de 0 (lot 20) |
| `20261126000000_loyalty_youfid.sql` | Fidélité YouFID (lot 21) |
| `20261127000000_proximity_push.sql` | Bons plans à proximité (lot 22) |
| `20261127010000_loyalty_points_per_euro_default.sql` | 1 point par euro par défaut (lot 21) |
| `20261128000000_splash360_webhooks.sql` | Webhooks Splash360 (lot 23) — **appliquée en production le 26/11** |
| `20261129000000_catalog_promotions.sql` | Promotions de catalogue (lot 24) — **appliquée en production le 26/11** |
| `20261130000000_loyalty_member_first_name.sql` | Prénom saisi gardé localement (YouFID, route 12) — **appliquée en production le 27/11** |
| `20261201000000_loyalty_member_consents.sql` | Consentements RGPD du club (ADR 0032) — **appliquée en production le 29/11** |
| `20261202000000_legal_documents.sql` | Documents légaux versionnés (lot 27, ADR 0033) — **appliquée en production le 29/11** |
| `20261203000000_menu_photo_mirrors.sql` | Photos de la carte allégées (ADR 0034) — **appliquée en production le 29/11** |
| `20261204000000_theme_hero_image.sql` | Visuel d'accueil de l'enseigne (ADR 0035) — **appliquée en production le 29/11** |
| `20261205000000_order_loyalty_rewards.sql` | Plusieurs cadeaux par commande (lot 28, ADR 0036) — **appliquée en production le 29/11** |

**2. Secrets de la fonction `api` en production** (Supabase → Edge Functions → Secrets ; jamais
dans le dépôt ni par message) :

| Secret | Valeur | Fourni par |
|---|---|---|
| `SPLASH360_CLIENT_ID`, `SPLASH360_CLIENT_SECRET` | Accès principal 4182 (commandes, ventes) — **posé le 26/11** ; le propriétaire garde les mêmes accès (pas de renouvellement) | Splash360 |
| `SPLASH360_TOKEN_URL`, `SPLASH360_SCOPE` | `https://api2.splash360.fr/oauth/v2/token`, `user` | — |
| `SPLASH360_MENU_CLIENT_ID`, `SPLASH360_MENU_CLIENT_SECRET` | Accès carte 4114 — **posé le 26/11**, mêmes accès conservés | Splash360 |
| `SPLASH360_MENU_TOKEN_URL`, `SPLASH360_MENU_TOKEN_AUTH`, `SPLASH360_MENU_PATH` | `https://api.splash360.fr/oauth/v2/token`, `body`, `/api/export/v2/menus` | — |
| `STRIPE_SECRET_KEY`, `STRIPE_PUBLISHABLE_KEY`, `STRIPE_WEBHOOK_SECRET` | Clés **live** + webhook Connect live vers `…/functions/v1/api/v1/webhooks/stripe` | Propriétaire (Stripe) |
| `STRIPE_PAYMENT_DOMAINS` | Domaine web de production (Apple Pay / Google Pay) | Équipe |
| `BREVO_API_KEY`, `EMAIL_SENDER`, `EMAIL_SENDER_NAME` | Clé Brevo de production, expéditeur vérifié | Propriétaire (Brevo) |
| `LOYALTY_OTP=1`, `LOYALTY_DEMO_LOGIN=0` | Déjà posés | — |
| `ANTHROPIC_API_KEY`, `AMBASSADOR_AI_LEGACY` | Plus nécessaires depuis le lot 30 (ADR 0039) : reconnaissance sur le téléphone. Seulement si l'on veut garder l'IA des anciennes routes : `AMBASSADOR_AI_LEGACY=1` et la clé | Propriétaire |
| `YOUFID_ACCOUNTS` | `{"chickenstreet":{"login":"…","password":"…"}}` (une ligne) | Propriétaire / Splash360 |
| `ADMIN_URL` | URL du back-office de production | Équipe |
| Jamais en production | `OTP_DEBUG_ECHO`, `NEXT_PUBLIC_SHOW_TEST_ACCOUNTS` | — |

**3. Fonction `api`** : déployer la même version que la recette, puis `GET /health` → 200 et, au
back-office (super-admin) : « Tester Splash360 » et « Tester YouFID » sur l'enseigne.

**4. Données de production** (back-office super-admin) : enseigne Chicken Street (Console
Splash360 → « Nouvelle enseigne » : sous-domaine `chickenstreet` ; puis thème et logo au studio) ;
restaurant « Chicken Street Siège » : « Voir comme le client » sur l'enseigne, page
**Restaurants** (lot 27) → « Nouveau restaurant » : nom, adresse, code postal, ville,
identifiant Splash360 **`1274`** (celui de l'export des ventes ; le 164 donné au départ ne
correspond pas), puis « Trouver la position depuis l'adresse » (Base Adresse Nationale, position
corrigeable à la main et vérifiable sur la carte) — sans position, pas d'« Autour de moi », ni de
livraison par rayon, ni de bons plans à proximité. Le restaurant est créé avec des réglages par
défaut (retrait seul) : compléter ses horaires dans « Horaires et commande ». Ensuite, page
Paiement : caisse réelle activée et compte Stripe connecté **live** du restaurant ; programme
ambassadeur (compte Instagram, bonus) ; documents légaux (page « Documents légaux ») ; compte
super-administrateur du propriétaire. La même page Restaurants ferme, rouvre ou supprime (sans
commande seulement) un restaurant ; le propriétaire de l'enseigne y corrige nom, adresse et
position, jamais l'identifiant Splash360.

**5. Applications** : export web de production pointé vers l'API de production
(`EXPO_PUBLIC_API_URL`), domaine et `STRIPE_PAYMENT_DOMAINS` ; back-office de production
(`NEXT_PUBLIC_API_URL`, `NEXT_PUBLIC_SUPABASE_URL`, clé publiable de production) ; Supabase Auth
(URL du site, SMTP Brevo) ; build EAS de production iOS/Android (caméra, partage, cartes
enregistrées, ticket en photo) puis publication sur les stores.

## Projet Supabase de production

`splash360-commande-production`, référence `azenkeuuejwwtbudvwqt`, région Paris (eu-west-3), créé
le 25/11. URL de l'API : `https://azenkeuuejwwtbudvwqt.supabase.co/functions/v1/api`.

### Installé et vérifié le 25/11

- Les 23 migrations de `supabase/migrations/`, versions alignées sur les fichiers
  (`supabase_migrations.schema_migrations`). **Aucune donnée** : ni `seed.sql`, ni enseigne,
  ni compte de test. 25 tables, RLS active sur toutes (accès serveur uniquement, ADR 0002).
- Contrôles Supabase : seulement des signalements « INFO » attendus (tables sans règle d'accès :
  voulu ; index inutilisés : base vide).
- Fonction Edge `api` (même code que la recette), `verify_jwt` désactivé (authentification faite
  par l'API). `GET /health` → 200 ; une enseigne inconnue → 404 propre.
- Secrets posés : `APP_ENV=production`, `DATABASE_POOLER_HOST` (connexion par le pooler,
  vérifiée : connexions « Supavisor » uniquement). Les autres (`SUPABASE_*`) sont fournis par
  Supabase.
- pg_cron : relance de caisse toutes les 10 s (`/health`) et purge nocturne de son historique
  (3h17 UTC). Premiers passages réussis.

### Reste à faire, et qui le fournit

| Élément | Qui | Variables / action |
|---|---|---|
| Compte super-administrateur | L'utilisateur (accord direct requis) | Compte Supabase Auth à l'adresse du propriétaire + ligne `staff_users` rôle `super_admin` (rattachée au compte par l'e-mail à la première connexion, comme `resolveStaff`). Le propriétaire choisit son mot de passe par le lien « mot de passe oublié » du back-office de production (Supabase Auth, e-mail de réinitialisation) une fois l'URL du site et l'envoi d'e-mails réglés. |
| Paiement en ligne | L'utilisateur (Stripe) | `STRIPE_SECRET_KEY`, `STRIPE_PUBLISHABLE_KEY` (clés **live**), webhook Connect live → `STRIPE_WEBHOOK_SECRET`, `STRIPE_PAYMENT_DOMAINS`. Sans elles, seul le paiement sur place fonctionne. |
| Caisse Splash360 | Splash360 (Abdoul) | Accès par restaurant (`SPLASH360_CLIENT_ID`, `SPLASH360_CLIENT_SECRET`, `SPLASH360_API_URL` si différent). |
| SMS et e-mails | L'utilisateur (Brevo) | `BREVO_API_KEY`, `EMAIL_SENDER`, `EMAIL_SENDER_NAME`, puis `LOYALTY_OTP=1` pour la connexion par code. Jamais `OTP_DEBUG_ECHO` en production. |
| Back-office et app de production | Équipe projet | Domaines, puis builds pointés vers l'API de production ; `ADMIN_URL` (liens d'invitation et retours Stripe). Jamais `NEXT_PUBLIC_SHOW_TEST_ACCOUNTS` en production. |
| Supabase Auth | L'utilisateur (tableau de bord) | URL du site et URL de redirection = back-office de production ; protection contre les mots de passe compromis ; SMTP personnalisé (Brevo) pour les e-mails d'invitation et de réinitialisation. |

## Connexion à la base par le pooler (25/11)

Le serveur se connecte par le pooler Supabase (Supavisor, mode transaction, port 6543) dès que
`DATABASE_POOLER_HOST` est posé (valeur non secrète, ex. `aws-0-eu-west-3.pooler.supabase.com`,
lue dans Supabase → Connect → Transaction pooler). L'adresse est construite avec le mot de passe de
`SUPABASE_DB_URL`, fourni et tenu à jour par Supabase : aucun mot de passe à recopier, y compris
après une réinitialisation. Le journal « Connexion base » indique au démarrage le mode utilisé.
`DATABASE_POOLER_URL` (adresse complète saisie à la main) reste accepté si l'hôte n'est pas posé.
Vérification : `pg_stat_activity` ne montre que quelques connexions « Supavisor ».

## Migration en attente pour la production

`20261125040000_ambassador_ticket_qr.sql` (scan du QR du ticket, parcours ambassadeur) : appliquée
en recette le 25/11, **à appliquer en production** au prochain déploiement, avant la fonction `api`
qui l'utilise. L'app installée (iOS/Android) a besoin d'un nouveau build EAS pour le scan
(module `expo-camera`, permission caméra) ; la version web l'a déjà.

## À appliquer en production au prochain déploiement (audit de sécurité du 25/11, ADR 0020)

1. Migrations, dans l'ordre : `20261125050000_staff_multi_tenant.sql` puis
   `20261125060000_loyalty_member_sessions.sql` (en plus de `20261125040000`, déjà notée).
2. Redéployer la fonction `api` (même code que la recette) : `APP_ENV=production` est déjà posé ;
   ne pas poser `LOYALTY_DEMO_LOGIN` (désactivée par défaut).
3. Option : `OTP_TENANT_HOURLY_LIMIT` (codes par enseigne et par heure, défaut 300).
4. Les membres du club devront se reconnecter une fois (nouveau format de jeton).

## Ambassadeur complet (lot 17, ADR 0022)

1. Migration `20261125070000_ambassador_flow.sql` (recette puis production), avant la fonction `api`
   qui l'utilise.
2. Secret `ANTHROPIC_API_KEY` (fonction Edge `api` et serveur Node) pour l'analyse de la photo ;
   option `AMBASSADOR_PHOTO_MODEL` (défaut `claude-opus-5-5`). Sans clé : toutes les photos sont
   « à vérifier » par le restaurant. La clé n'est jamais dans le dépôt ni dans l'application.
3. Rien à planifier : la tâche « ambassadeur » (contrôle à +20 h, crédit à +24 h) tourne au fil du
   trafic client (Edge) ou chaque minute (serveur Node), comme la relance de la caisse.

## Achat vérifié : ticket photographié (lot 20, ADR 0025)

1. Migrations `20261125100000_ambassador_ticket_photo.sql` (déjà en recette) puis
   `20261125110000_ambassador_ticket_id.sql` (recette puis production), avant la fonction `api`.
2. Aucune nouvelle variable : `ANTHROPIC_API_KEY` (et `AMBASSADOR_PHOTO_MODEL`) servent aussi à
   lire le ticket ; l'export des ventes utilise les identifiants Splash360 existants
   (`SPLASH360_ORDERS_*` s'ils sont posés). Sans clé, le client tape le numéro ; sans identifiants
   ou sans restaurant branché (`splash360_live`), les tickets photographiés restent « à vérifier »
   par l'équipe et ne sont jamais crédités automatiquement.
3. Rien à planifier : la vérification passe dans la même tâche « ambassadeur » (une page de
   l'export par minute au plus).

## Reconnaissance des photos sur le téléphone (lot 30, ADR 0039)

1. Migration `20261206000000_ambassador_ticket_manual.sql` (recette puis production), **avant**
   l'API qui l'utilise : état `manual` du ticket (saisi à la main avec son total, à vérifier).
2. API : sans `AMBASSADOR_AI_LEGACY=1`, les anciennes routes `photo-check` et `ticket-photo`
   répondent sans IA (photo « à vérifier », ticket à taper) : plus aucun appel payant. Le secret
   `ANTHROPIC_API_KEY` peut être retiré de la fonction Edge et du serveur Node.
3. **Nouveau build EAS obligatoire** (module local `photo-recognition`, `expo-image-picker`,
   `expo-sharing`) : version **1.3.0** dans `apps/mobile/app.json` (`runtimeVersion` suit la
   version : aucune mise à jour OTA de ce code n'atteint un binaire 1.2.x).
   - Premier build : vérifier que Gradle trouve `com.google.mlkit:image-labeling` et
     `com.google.mlkit:text-recognition` (versions à confirmer, ADR 0039) et que le pod
     `PhotoRecognition` (framework Vision) compile.
   - À tester sur un build de développement ou de prévisualisation (pas Expo Go, où les étapes
     photo sont masquées) : photo d'un plat (acceptée), d'un objet (« reprends la photo »), d'un
     ticket Splash360 (identifiant, date, heure, total proposés), d'un ticket illisible (saisie
     pré-remplie, participation « à vérifier » au back-office).
4. Permissions (`app.json`) :
   - iOS : `NSCameraUsageDescription` (texte commun à `expo-camera` et `expo-image-picker` : QR,
     photo du ticket et du produit, analysées sur le téléphone), `NSPhotoLibraryUsageDescription`
     (exigée par `expo-image-picker`, non utilisée : l'application ne prend que des photos) ;
   - Android : `CAMERA` (déjà présente) ; `RECORD_AUDIO` retirée (`microphonePermission: false`).
   - Fiches des boutiques : la photo n'est plus envoyée ni conservée (données collectées : seuls
     l'identifiant, la date, l'heure et le montant du ticket).
5. Version web : les étapes photo affichent l'invitation à télécharger l'application ; rien à
   configurer.

## Cartes bancaires enregistrées (lot 18, ADR 0023)

1. Migration `20261125080000_stripe_customers.sql` (recette puis production), avant la fonction
   `api` qui l'utilise.
2. Rien d'autre à poser : mêmes clés Stripe que le paiement. Option `CLIENT_APP_URL` (https) :
   retour après 3-D Secure si l'application n'en fournit pas.
3. CORS : l'en-tête `X-Member-Token` est autorisé par l'API (déjà dans le code).

## Fidélité réelle YouFID (lot 21, ADR 0026)

1. Migration `20261126000000_loyalty_youfid.sql` (recette puis production), **avant** la fonction
   `api` qui l'utilise : tables `loyalty_members_youfid`, `loyalty_operations`,
   `loyalty_program_settings` (RLS, accès serveur).
2. Secret `YOUFID_ACCOUNTS` (fonction Edge `api` et serveur Node), par exemple
   `{"chickenstreet": {"login": "…", "password": "…"}}` — posé par le propriétaire en recette le
   25/11. Facultatifs : `YOUFID_BASE_URL`, `YOUFID_DEVICE_ID`. Aucun identifiant dans le dépôt.
3. Vérifier au back-office (super-administrateur, page Enseignes) : « Tester YouFID » doit
   afficher le numéro de marchand et le nombre de cadeaux.
4. Activer la connexion par SMS (`LOYALTY_OTP=1`, Brevo) : l'inscription YouFID se fait par
   téléphone uniquement.
5. Suivi : page Fidélité du back-office, « Opérations à vérifier ». Une opération « issue
   inconnue » n'est jamais renvoyée automatiquement : vérifier le solde du client chez YouFID,
   corriger (ajout de points) si besoin, puis « Marquer comme vérifiée ». Journal du serveur :
   messages « Fidélité YouFID : … » (sans donnée client).
6. Attention : le compte marchand configuré en recette est réel ; chaque test crédite de vrais
   clients YouFID tant que Splash360 n'a pas fourni de compte de test.

## Bons plans à proximité (lot 22, ADR 0027)

1. Migration `20261127000000_proximity_push.sql` (recette puis production), **avant** l'API qui
   l'utilise : tables `proximity_settings`, `proximity_devices`, `proximity_events` (RLS, accès
   serveur). Aucune variable d'environnement nouvelle : l'envoi passe par le service push Expo
   déjà utilisé (`EXPO_ACCESS_TOKEN` facultatif). La fonction n'existe que si le club fidélité est
   actif pour l'enseigne ; elle reste **désactivée** tant que le gérant ne l'active pas
   (back-office → « Bons plans à proximité »).
2. Purge : les événements de plus de 90 jours sont effacés toutes les heures par l'API (serveur
   Node et fonction Edge, au fil du trafic client). Pas de pg_cron nécessaire.
3. **Nouveau build EAS obligatoire** (modules natifs `expo-location`, `expo-task-manager`) :
   - augmenter `version` dans `apps/mobile/app.json` **avant** le build (`runtimeVersion` suit la
     version : une mise à jour OTA contenant ce code ne doit jamais atteindre un ancien binaire,
     qui n'a pas les modules natifs) ;
   - `eas build --profile <enseigne>-production --platform all`, puis `eas submit` ;
   - à tester sur un build de développement ou de prévisualisation (pas Expo Go) : iOS demande
     d'abord « Pendant l'utilisation », puis propose « Toujours » ; Android 11+ renvoie vers les
     réglages pour « Toujours autoriser ».
4. Permissions ajoutées par la configuration (`app.json`, greffon `expo-location`) :
   - iOS : `NSLocationWhenInUseUsageDescription`, `NSLocationAlwaysAndWhenInUseUsageDescription`,
     `NSLocationAlwaysUsageDescription`, `UIBackgroundModes` = `location` (et `fetch`, ajouté
     d'office par `expo-task-manager`, non utilisé) ;
   - Android : `ACCESS_COARSE_LOCATION`, `ACCESS_FINE_LOCATION`, `ACCESS_BACKGROUND_LOCATION`,
     `RECEIVE_BOOT_COMPLETED` (zones réinscrites après redémarrage). Pas de service au premier
     plan (`isAndroidForegroundServiceEnabled: false`) : le géorepérage n'en a pas besoin.
5. Revue Apple (App Store Connect → Notes pour la revue), texte proposé :

   > L'application propose une fonction facultative, « Bons plans à proximité » (Compte →
   > Bons plans à proximité), désactivée par défaut et réservée aux membres du club fidélité.
   > Quand le membre l'active, nous demandons l'autorisation de position « Toujours » pour
   > surveiller, par la surveillance de régions de Core Location, l'entrée dans un rayon de
   > 200 m autour de nos restaurants (20 régions au plus), même application fermée. À l'entrée
   > dans une région, l'application envoie à notre serveur uniquement l'identifiant du
   > restaurant ; aucune coordonnée n'est transmise ni enregistrée, et aucun historique de
   > déplacement n'est constitué. Le serveur peut alors envoyer une notification (au plus une
   > par jour, jamais la nuit). La fonction se désactive à tout moment depuis le même écran, ce
   > qui arrête la surveillance et efface l'appareil de notre liste. Pour tester : se connecter
   > au club, ouvrir Compte → Bons plans à proximité, activer, puis simuler une position proche
   > d'un restaurant de l'enseigne.

6. Google Play (Contenu de l'application → Autorisations de localisation) : déclarer la position
   en arrière-plan pour « Bons plans à proximité » avec le même texte et une courte vidéo
   montrant l'écran d'accord puis la demande d'autorisation.
7. Non vérifié en intégration continue : comportement réel des zones sur appareil (délai de
   détection, précision de 100 à 200 m, application terminée sur Android). À contrôler sur un
   iPhone et un Android avant d'activer la fonction pour une enseigne.

## Suppression du compte dans l'application (ADR 0028)

1. Aucune migration ni variable nouvelle : déploiement de l'API, puis de l'application (mise à
   jour OTA possible : aucun module natif ajouté). Déployer l'API **avant** l'application : un
   ancien serveur répond 404 à `DELETE …/loyalty/me` et l'application affiche « Suppression
   impossible ».
2. Revue App Store (règle 5.1.1(v)) : chemin à indiquer dans les notes de revue — se connecter
   au club, puis **Compte → Supprimer mon compte** → « Supprimer définitivement mon compte ».
   Google Play (Sécurité des données → Suppression des données) : même chemin, plus la demande à
   l'enseigne.
3. Enseignes YouFID : chaque suppression ajoute `loyalty.erasure_requested` à la page Journal du
   back-office : c'est un rappel. L'enseigne (le propriétaire) demande l'effacement **par e-mail à
   YouFID** (identifiant YouFID `usr_id` = colonne Cible), fait **sous un mois au plus** (RGPD ;
   l'application annonce 30 jours au client).

## Webhooks Splash360 (lot 23, ADR 0029)

1. Migration `20261128000000_splash360_webhooks.sql` (recette puis production), **avant** l'API
   qui l'utilise : colonne `restaurants.splash360_station_id` (unique), table
   `menu_stock_overrides` (RLS, serveur), table `splash360_private.webhook_receipts` (schéma privé).
2. Secret `SPLASH360_WEBHOOK_SECRETS` : valeurs `whsec_…` transmises par Splash360 par un canal
   sûr, à poser **uniquement** en secret (recette : `supabase secrets set
   SPLASH360_WEBHOOK_SECRETS=… --project-ref yfrvtrebukdbxnuqhlfy` ; production : secret de la
   fonction ou du serveur). Plusieurs secrets séparés par des virgules ; pendant un changement de
   secret (24 h), garder l'ancien et le nouveau, puis retirer l'ancien. Un secret mal recopié
   empêche le démarrage (message avec son rang, jamais sa valeur).
3. URL à donner à Splash360 (une par événement ; Splash360 ajoute la station en dernier segment) :

   | Événement | Recette | Production |
   |---|---|---|
   | Disponibilité | `https://yfrvtrebukdbxnuqhlfy.supabase.co/functions/v1/api/v1/webhooks/splash360/stock` | `https://azenkeuuejwwtbudvwqt.supabase.co/functions/v1/api/v1/webhooks/splash360/stock` |
   | Prix de livraison | `https://yfrvtrebukdbxnuqhlfy.supabase.co/functions/v1/api/v1/webhooks/splash360/prices` | `https://azenkeuuejwwtbudvwqt.supabase.co/functions/v1/api/v1/webhooks/splash360/prices` |
   | Catalogue | `https://yfrvtrebukdbxnuqhlfy.supabase.co/functions/v1/api/v1/webhooks/splash360/catalog` | `https://azenkeuuejwwtbudvwqt.supabase.co/functions/v1/api/v1/webhooks/splash360/catalog` |
   | Commandes | `https://yfrvtrebukdbxnuqhlfy.supabase.co/functions/v1/api/v1/webhooks/splash360/orders` | `https://azenkeuuejwwtbudvwqt.supabase.co/functions/v1/api/v1/webhooks/splash360/orders` |

   La fonction Edge `api` doit accepter les appels sans jeton Supabase (`verify_jwt = false`,
   comme pour le webhook Stripe) : Splash360 n'envoie que ses en-têtes `webhook-*`.
4. Rattacher chaque station : back-office (super-administrateur) → Paiement → Caisse Splash360 →
   « Station Splash360 » du restaurant (identifiant client de la station, ex. `123_4abc5def`).
   Une station encore inconnue est acceptée (2xx) et apparaît dans « Webhooks reçus » avec le
   résultat « Station inconnue » : son identifiant complet s'y lit.
5. Contrôle : demander à Splash360 la vérification des URL (challenge) puis un appel de test par
   URL (§8.5) ; chacun apparaît dans « Webhooks reçus » (« Appel de test »). Les appels reçus sont
   gardés 7 jours (purge horaire).
6. Effets en exploitation : un article hors stock en caisse disparaît des articles commandables
   en quelques secondes (carte et devis) ; une commande annulée en caisse est annulée (sur place)
   ou remboursée intégralement (payée en ligne), le client est prévenu ; une commande à payer sur
   place encaissée en caisse passe à « remise » (points du club acquis). Un « encaissée » de la
   caisse ne rend **jamais** « payée » une commande en ligne : seul Stripe le fait.

## Photos de la carte allégées (ADR 0034)

Les photos Splash360 (PNG 360 × 360 de 140 à 170 Ko, ~0,85 s chacune, ~160 par carte) sont
copiées une fois dans Supabase Storage puis servies en WebP redimensionné par le CDN de Supabase.

1. **Activer les transformations d'image** (une fois par projet, recette et production) :
   tableau de bord Supabase → Storage → Settings → « Enable Image Transformations ». Réservé au
   plan Pro et au-delà. Sans cette option, les adresses `/render/image/` échouent : couper alors
   la fonction (`MENU_PHOTO_MIRROR=0`) le temps de l'activer.
2. Migration `20261203000000_menu_photo_mirrors.sql` (recette puis production), **avant** l'API :
   table `menu_photo_mirrors` (RLS, serveur uniquement) et bucket public `menu-photos` (5 Mo
   maximum, PNG / JPEG / WebP). Vérifier ensuite dans Storage que le bucket existe et est public.
3. Aucun secret à poser : sur Edge, `SUPABASE_URL` et `SUPABASE_SERVICE_ROLE_KEY` sont fournis par
   Supabase ; sur le serveur Node, ce sont les variables déjà utilisées pour les invitations. La
   fonction est active par défaut en recette et en production ; `MENU_PHOTO_MIRROR=0` la coupe
   aussitôt (`supabase secrets set MENU_PHOTO_MIRROR=0 --project-ref …`), les adresses d'origine
   étant alors servies.
4. Fonctionnement : à la première lecture d'une carte, les photos partent avec leur adresse
   d'origine et sont copiées en tâche de fond (4 à la fois, 10 s et 5 Mo au plus chacune, seules
   les adresses `storage.googleapis.com/…/youtill-medias-storage/…` en HTTPS). Les lectures
   suivantes (au plus 60 s après, autres instances comprises) reçoivent
   `https://<projet>.supabase.co/storage/v1/render/image/public/menu-photos/<empreinte>.png?width=480&quality=70&resize=contain`.
   Une copie en échec est retentée après 6 h (motif dans `menu_photo_mirrors.last_error`).
5. Coût attendu : une seule taille par photo, donc une « image d'origine » facturée par photo
   distincte et par mois : 100 incluses au plan Pro, puis 5 $ les 1 000. Pour une enseigne
   d'environ 160 photos : de l'ordre de 0,30 $ par mois au-delà du quota ; stockage négligeable
   (~25 Mo pour 160 photos). Une photo partagée entre enseignes n'est copiée et comptée qu'une fois.
6. Contrôle : ouvrir une carte deux fois à une minute d'intervalle et vérifier qu'une adresse
   `…/render/image/public/menu-photos/…` répond en `image/webp` (navigateur) ;
   `select status, count(*) from menu_photo_mirrors group by 1;`.
