# ADR 0034 — Photos de la carte allégées : copie dans Supabase Storage et transformations d'image

- Statut : acceptée (29 novembre 2026)
- Liens : ADR 0002 (le client ne parle qu'à l'API), ADR 0016 (bucket `brand-assets`), ADR 0029
  (tâches de fond après la réponse), documentation Supabase « Storage Image Transformations » et
  « Edge Functions — Environment variables » (relues le 29/11).

## Contexte

Les photos des produits viennent de Splash360 (`image.location`) sous la forme
`https://storage.googleapis.com/download/storage/v1/b/youtill-medias-storage/o/organizations%2F…png?generation=…&alt=media`.
Mesuré : PNG 360 × 360 de 140 à 170 Ko, environ 0,85 s par photo, `cache-control: public,
max-age=3600`. Une carte en compte environ 160 : l'application se charge lentement sur téléphone.

L'organisation Supabase est au plan Pro : les **transformations d'image** de Storage sont
disponibles (`/storage/v1/render/image/public/<bucket>/<chemin>?width=…&quality=…&resize=…`).
Elles renvoient du WebP aux clients qui l'acceptent, passent par le CDN de Supabase et sont
facturées à l'« image d'origine » distincte (100 par mois incluses, puis 5 $ les 1 000). Elles ne
s'appliquent qu'aux fichiers rangés dans un bucket Supabase, pas à une adresse externe.

Aucun CDN d'image tiers (contrainte : rester dans Supabase et notre API).

## Décisions

### Copie (« miroir »)

- Bucket **public** `menu-photos` créé par migration (`20261203000000_menu_photo_mirrors.sql`),
  5 Mo au plus, PNG / JPEG / WebP. Insertion gardée par la présence du schéma `storage` (absent
  de la base Postgres nue des tests), comme `brand-assets`.
- Chemin = **empreinte SHA-256 de l'adresse source** (hexadécimal) + extension du **format réel**
  lu dans les octets (`<empreinte>.png|jpg|webp`) : une même photo Splash360 n'est copiée qu'une
  fois, quelle que soit l'enseigne. Une photo modifiée chez Splash360 change d'adresse
  (`generation=…`), donc d'empreinte : nouvelle copie, jamais d'image périmée dans le CDN.
- Sources admises seulement : HTTPS, port par défaut, sans identifiants,
  `storage.googleapis.com` sous `/download/storage/v1/b/youtill-medias-storage/o/`,
  `/storage/v1/b/youtill-medias-storage/o/` ou `/youtill-medias-storage/` (chemin normalisé par
  `URL`). Les photos de démonstration (`bills-burger.fr`, bucket `bills-burger`) et tout autre hôte
  gardent leur adresse d'origine. Un nouvel hôte réel de Splash360 s'ajoute à la liste
  `ALLOWED_SOURCES` (`apps/api/src/menu-photos/photo-url.ts`), avec son test.
- Téléchargement : redirections **refusées** (`redirect: 'error'`, la liste ne peut pas être
  contournée), 10 s au plus, `content-type: image/*`, 5 Mo au plus (annoncés puis comptés à la
  lecture), format vérifié sur les octets (PNG, JPEG, WebP ; SVG refusé). Dépôt par l'API REST de
  Storage (`POST /storage/v1/object/menu-photos/<chemin>`, `x-upsert: true`, `Cache-Control:
  max-age=31536000`) avec la clé de service, côté serveur uniquement (`createSupabaseAssetStorage`
  réutilisé, ADR 0016). La clé n'est jamais journalisée ni renvoyée.

### Suivi : table `menu_photo_mirrors`

- Une ligne par **enseigne** et par empreinte : `tenant_id`, `source_url_hash`, `source_url`,
  `object_path`, `status` (`ready` | `failed`), `bytes`, `last_error` (motif court, sans secret),
  `attempts`, dates. RLS active sans politique (serveur uniquement), test pgTAP dédié ; le test
  générique (`tenant_id` sur toute table publique) s'applique sans exception.
- Le fichier est partagé : avant de télécharger, `findReady(empreinte)` cherche une copie prête
  pour n'importe quelle enseigne et l'enregistre pour la nouvelle, sans nouveau téléchargement.
  Le `tenant_id` permet de savoir quelle enseigne affiche quelle photo et de tout effacer avec
  l'enseigne (`on delete cascade`) ; le fichier, partagé, n'est pas effacé (quelques Ko).
- Échec : noté (`failed`), retenté après 6 h.

### Quand

- À la **lecture de la carte** (`GET /v1/tenants/:sous-domaine/restaurants/:id/menu` et aperçu du
  back-office), une fois la carte construite : les photos admises sans copie (ni échec récent)
  sont mises en file et copiées **en tâche de fond**, 4 à la fois, sans jamais retarder la
  réponse. Sur Supabase Edge, la tâche passe par la fonction `background` d'`edge.ts`
  (`EdgeRuntime.waitUntil`, comptée comme requête en cours, comme les webhooks Splash360) ; sur
  Node, promesse détachée. Une même photo n'est jamais en file deux fois (clé enseigne + empreinte),
  la file est bornée (2 000).
- Placé dans les routes plutôt que dans `MenuCache` : le cache ne connaît que le restaurant, alors
  que le suivi est par enseigne ; le calcul des prix et la commande n'ont pas besoin des photos.

### Service

- `rewrite(tenantId, carte)` remplace l'adresse de chaque photo copiée par
  `https://<projet>.supabase.co/storage/v1/render/image/public/menu-photos/<chemin>?width=480&quality=70&resize=contain`.
  Contrat inchangé (`imageUrl` reste une chaîne) : aucune modification de l'application.
- **Une seule largeur, 480 px** : couvre une vignette d'environ 240 pt en 2x ; les photos source
  font 360 px, une seconde taille (720 pour la fiche produit) n'apporterait aucun détail et
  doublerait le nombre d'images facturées. `quality=70` ; `resize=contain` garde toute la photo
  (pas de recadrage). Le WebP est choisi par Supabase selon l'en-tête `Accept` du client.
- État des copies relu par enseigne au plus toutes les 60 s (autres copies de la fonction), mis à
  jour aussitôt sur l'instance qui copie. Toute erreur (base, stockage, réseau) : adresse
  d'origine servie, jamais d'erreur pour le client.

### Interrupteur

`MENU_PHOTO_MIRROR` : `0` coupe tout (adresses d'origine, aucune copie), `1` force ; absent, actif
en recette et en production, à condition d'avoir l'URL du projet et la clé de service
(`SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, fournies par Supabase aux Edge Functions ; posées
à la main sur le serveur Node). Coupé en développement et dans les tests. Sur Edge, un secret
changé s'applique sans redéploiement.

## Conséquences

- Gain attendu : PNG de 140 à 170 Ko → WebP de l'ordre de 15 à 30 Ko, servi par le CDN de
  Supabase (Cloudflare) au lieu de Google Cloud Storage.
- Première lecture d'une carte : photos d'origine ; les suivantes (au plus 60 s après) : photos
  allégées. L'application garde son cache d'image par adresse : une photo passe une fois de
  l'adresse d'origine à l'adresse allégée.
- À faire par l'exploitant : activer « Enable Image Transformations » (Storage → Settings) sur
  chaque projet, appliquer la migration (`docs/mise-en-production.md`).
- Coût : une image d'origine facturée par photo distincte et par mois (une seule taille) ; pour
  ~160 photos par enseigne, quelques dizaines de centimes par mois au-delà des 100 incluses.
- Non vérifié faute d'accès à un projet depuis cet environnement : comportement exact de
  `resize=contain` quand la largeur demandée (480) dépasse la source (360) — agrandissement ou
  non. Dans les deux cas le WebP reste bien plus léger que le PNG ; à mesurer en recette.
- Les adresses renvoyées par Splash360 avec redirection seraient notées en échec
  (`fetch_failed`) et resteraient à leur adresse d'origine.
