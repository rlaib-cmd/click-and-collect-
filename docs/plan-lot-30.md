# Lot 30 — Reconnaissance des photos sur le téléphone

**Demande** (propriétaire, 05/12) : la reconnaissance des photos du programme ambassadeur se fait
sur le téléphone (Google ML Kit sur Android, Apple Vision sur iOS), plus aucun appel payant à
l'IA ; étapes photo réservées aux applications ; ticket illisible → numéro et montant tapés,
vérifiés par l'équipe. ADR 0039.

## Ce qui est construit

| Étape | Contenu |
|---|---|
| 1 | **Règles pures** (`@splash360/core`) : `evaluateFoodLabels` (mots « nourriture », confiance ≥ 0,6), `parseTicketText` (identifiant, date, heure, total, numéro fiscal, avec lectures bruitées), `parseEuroAmount`, `cleanTicketId` et `isCalendarDate` (repris par le serveur) ; tests avec des textes de tickets réalistes |
| 2 | **Contrat et base** : `ticketScan`, `ticketTotalCents`, `photoOnDevice` dans la participation ; état `manual` du ticket (`20261206000000_ambassador_ticket_manual.sql`, test pgTAP), jamais crédité automatiquement ; `adminTicketCheckSchema` pour le back-office |
| 3 | **API** : champs du téléphone recontrôlés (formats, date réelle, fenêtre de 7 jours, étiquettes), ticket lu → rapprochement Splash360 inchangé ; numéro tapé avec total → `manual` (ou vérifié comme un QR s'il contient le `ticket_id`) ; anciennes routes sans IA sauf `AMBASSADOR_AI_LEGACY=1` |
| 4 | **Back-office** : « Saisi à la main : à vérifier » et total tapé ; acteur « le téléphone du client » dans l'historique |
| 5 | **Module natif local** `apps/mobile/modules/photo-recognition` : Kotlin (ML Kit embarqué) et Swift (Vision), enveloppe TypeScript sans exception (`unsupported` / `failed`), variante web ; tests de l'enveloppe |
| 6 | **Application** (1.3.0) : photo du ticket et du produit avec `expo-image-picker`, reconnue sur le téléphone ; ticket lu à confirmer, illisible → saisie pré-remplie (numéro fiscal, total) ; photo sans nourriture → « reprends la photo » ; partage de la photo avec `expo-sharing` ; version web et Expo Go : invitation à télécharger l'application ; permissions en français |

## Vérification

- `pnpm format:check && pnpm lint && pnpm typecheck && pnpm test` à la racine.
- Migrations, `seed.sql` et les 27 fichiers pgTAP sur un Postgres 16 local (avec les rôles
  `anon`, `authenticated`, `service_role` et les droits par défaut de Supabase) : tous verts ;
  tests d'intégration Postgres de `@splash360/db` : verts.
- `expo prebuild --platform all --clean --no-install` : le module local est trouvé par
  l'autolinking (Android `expo.modules.photorecognition.PhotoRecognitionModule`, pod
  `PhotoRecognition`), textes des permissions dans `Info.plist`, `RECORD_AUDIO` retirée.
- `expo export` web et Android : paquets JavaScript construits ; configuration des marques
  (`expo config`) valide.
- **Non vérifié ici** : compilation Gradle du module Android (ni SDK Android ni JDK 17 dans
  l'environnement, dépôt Maven de Google inaccessible), compilation Swift (pas de macOS), essais
  sur de vrais téléphones. À faire au premier build EAS de développement (voir
  `docs/mise-en-production.md`).

## Mise en production

Voir `docs/mise-en-production.md`, section « Reconnaissance des photos sur le téléphone ».
Questions ouvertes : `docs/questions-en-attente.md` (R1 à R4).
