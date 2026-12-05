# ADR 0039 — Reconnaissance des photos sur le téléphone (ML Kit et Vision)

- Statut : Acceptée
- Date : 05/12/2026
- Complète les ADR 0022 (photo du produit) et 0025 (« Achat vérifié ») ; lot 30

## Contexte

Programme ambassadeur : deux étapes envoyaient une photo à l'API, qui appelait un modèle Claude
payant (`AMBASSADOR_PHOTO_MODEL`) :

- photo de la story (`POST …/ambassador/photo-check`) : on voit un produit de l'enseigne ?
- photo du ticket (`POST …/ambassador/ticket-photo`) : identifiant Splash360 de la vente
  (`ticket_id`), date, heure et total, puis rapprochement avec l'export des ventes (ADR 0025).

Décisions du propriétaire (05/12) : la reconnaissance se fait **sur le téléphone** (Google ML Kit
sur Android, Apple Vision sur iOS), plus aucun appel payant dans le parcours ; les étapes photo
sont **réservées aux applications** ; si le ticket est illisible, le client tape le numéro et le
total, et la participation est **vérifiée par l'équipe** (sans IA). Risque accepté : on ne vérifie
plus que la photo montre un produit **de l'enseigne**, seulement qu'on y voit à manger ou à boire.

Constat sur les versions installées : les applications 1.2.x n'ont pas de module photo
(`photoSupported = false` sur iOS et Android) ; seule la **version web** appelait les deux routes
payantes. La version web est servie à jour à chaque déploiement.

## Décision

1. **Module natif local** `apps/mobile/modules/photo-recognition` (API Expo Modules, autolinking
   des modules locaux) : `labelImage(uri)` → `{ label, confidence }[]` et `recognizeText(uri)` →
   `{ text, lines }`.
   - Android (Kotlin) : ML Kit **modèles embarqués** (hors ligne, sans Google Play Services) :
     `com.google.mlkit:image-labeling:17.0.9` (seuil 0,3, 25 étiquettes au plus) et
     `com.google.mlkit:text-recognition:16.0.1` (alphabet latin), lignes dans l'ordre de ML Kit.
   - iOS (Swift) : Vision `VNClassifyImageRequest` (seuil 0,3) et `VNRecognizeTextRequest`
     (`accurate`, `fr-FR`, **sans correction linguistique** pour ne pas « corriger »
     l'identifiant hexadécimal), lignes triées de haut en bas.
   - Enveloppe TypeScript (`index.ts`) : `requireOptionalNativeModule` ; module absent (web,
     Expo Go, binaire sans le module) → `{ ok: false, reason: 'unsupported' }`, échec natif →
     `failed`, jamais d'exception ; réponses natives contrôlées champ par champ. Variante web
     (`PhotoRecognitionModule.web.ts`) : module nul.
   - Photo prise avec `expo-image-picker` (appareil photo), partagée telle quelle avec
     `expo-sharing` ; **la photo ne quitte jamais le téléphone**. Le cadre de l'enseigne dessiné
     sur la photo (version web, lot 17) n'existe pas dans les applications.
2. **Règles pures dans `@splash360/core`**, partagées par l'application et le serveur :
   - `evaluateFoodLabels` : photo acceptée si une étiquette dont un mot désigne à manger ou à boire
     (`FOOD_WORDS` : food, dish, meal, pizza, burger, sandwich, fries, hotdog, taco, kebab,
     chicken, salad, sushi, noodles, dessert, drink, beverage, soda, juice, coffee, restaurant…,
     plus « hot dog » et « ice cream ») a une confiance **≥ 0,6** (`FOOD_LABEL_MIN_CONFIDENCE`).
     0,6 laisse passer un plat bien cadré (les deux plateformes donnent en général 0,8 à 0,95 pour
     « Food ») et écarte les étiquettes incertaines ; les 5 étiquettes retenues sont gardées.
     Sinon, le client reprend la photo.
   - `parseTicketText` : identifiant (UUID 8-4-4-4-12 ; tirets typographiques, majuscules,
     confusions O→0, I/l/|→1, S→5, Z→2, UUID coupé sur deux lignes ou sans tirets ; jamais le
     numéro fiscal « Ticket : T… » ni le « #22 »), date (« 25 nov. 2026 », jj/mm/aaaa, jj.mm.aa,
     ISO ; date réelle du calendrier), heure (sur la ligne de la date, sinon ailleurs ; « 19h04 »),
     total (ligne « TOTAL TTC » ou « NET A PAYER », montant sur la ligne ou la suivante, virgule
     ou point, milliers ; sinon ligne de règlement ; 10 000 € au plus), numéro fiscal (pré-remplit
     la saisie). Lisible = identifiant **et** date.
   - `parseEuroAmount` (montant tapé), `cleanTicketId` et `isCalendarDate` (repris par le
     serveur).
3. **Contrat** (`POST …/ambassador/entries`), champs ajoutés, tous facultatifs :
   - `ticketScan: { ticketId, date, time, totalCents }` : ticket lu sur le téléphone ;
   - `ticketTotalCents` avec `ticketRef` : ticket tapé à la main avec son total ;
   - `photoOnDevice: { labels }` (1 à 10 étiquettes) : photo reconnue sur le téléphone.
   Un seul ticket parmi `ticketQr`, `ticketPhoto`, `ticketScan` ; `photoCheck` et
   `photoOnDevice` exclusifs. **Aucune photo** dans la requête.
4. **Serveur : données du téléphone = entrée non sûre.**
   - `ticketScan` : formats (zod), date réelle, fenêtre de 7 jours (journée comptable, ADR 0025),
     puis exactement le parcours d'un ticket photographié : `ticket_check = 'pending'`, référence
     = `ticket_id` en majuscules (une participation par vente, quel que soit le moyen),
     rapprochement avec l'export Splash360 inchangé (`verified` / `unpaid` / `not_found` /
     `pending`), **jamais de crédit sans vente encaissée retrouvée** ou validation par l'équipe.
     Un identifiant inventé finit `not_found`, « à vérifier ». Événement `ticket_read` par
     « téléphone ».
   - Numéro tapé **avec** total : s'il contient un `ticket_id`, il est vérifié comme un QR de
     borne (`pending`) ; sinon nouvel état **`manual`** : participation « à vérifier »
     (`needs_review`), **jamais créditée automatiquement** (`TICKET_CHECKS_BLOCKING_CREDIT`),
     total tapé gardé dans `ticket_total_cents` ; l'équipe compare au ticket puis « Valider
     maintenant » ou « Refuser ».
   - `photoOnDevice` : les étiquettes sont recontrôlées avec `evaluateFoodLabels` ; acceptée →
     verdict `accepted` par « téléphone », motif « Reconnue sur le téléphone : Pizza (81 %) » ;
     sinon `doubtful` (à vérifier), jamais un refus sur une donnée du téléphone.
   - Côté client, `manual` est rendu `unverified` (étape « à vérifier ») : les versions 1.2.x
     ne connaissent pas cet état et rejetteraient la liste. Le back-office reçoit `manual`.
5. **Anciennes routes** (`photo-check`, `ticket-photo`) **gardées** : un onglet web chargé avant
   le déploiement peut encore les appeler. L'IA n'y est branchée qu'avec
   `AMBASSADOR_AI_LEGACY=1` **et** `ANTHROPIC_API_KEY` (serveur Node et fonction Edge) ; par
   défaut elles répondent sans IA (photo « à vérifier », ticket illisible → saisie). Le jeton
   `ticketPhoto` reste accepté. Aucune clé ni secret dans l'application.
6. **Version web** : `photoSupported = false` ; l'étape ticket et l'étape story affichent
   « La photo du ticket et de ton produit se fait dans l'application… » ; aucun appel de
   reconnaissance ; le scan du QR et la saisie (numéro et montant) restent possibles. Même
   comportement dans une application sans le module natif (Expo Go).
7. **Migration** `20261206000000_ambassador_ticket_manual.sql` : `ticket_check` accepte
   `manual` ; contrainte `ambassador_entries_ticket_id` : `manual` ⇔ sans identifiant et avec
   total ; un ticket non vérifié reste sans total. Test pgTAP
   `ambassador_ticket_manual_test.sql`. Pas de nouvelle table.
8. **Application 1.3.0** : nouveaux modules natifs (module local, `expo-image-picker`,
   `expo-sharing`) ; `runtimeVersion` suit la version, donc aucune mise à jour OTA de ce code
   n'atteint un binaire 1.2.x.

## Conséquences

- Plus aucun appel payant dans le parcours ; la photo n'est plus jamais transmise.
- La force du contrôle anti-fraude du ticket est inchangée : le crédit dépend toujours de la
  vente retrouvée encaissée dans l'export Splash360 et de l'unicité par vente. Comme pour le QR
  de borne, connaître le `ticket_id` d'une vente encaissée suffit : la photo ne prouvait pas
  davantage la possession du ticket.
- Le contrôle de la photo devient indicatif : un client modifié peut envoyer des étiquettes
  « nourriture ». Risque accepté ; la story reste contrôlée par l'équipe (mention, retrait).
- Un ticket illisible donne du travail à l'équipe (à vérifier), au lieu d'un ticket « non
  vérifié » crédité après la mention.
- Numéro tapé **sans** total (versions 1.2.x, ou client modifié) : inchangé, « non vérifié »,
  crédité après la mention comme avant (voir question ouverte 3).

## Questions ouvertes pour le propriétaire

1. Vocabulaire réel des étiquettes ML Kit et Vision sur de vraies photos de produits : à
   vérifier sur appareil, liste et seuil à ajuster dans `packages/core/src/photo-labels.ts`.
2. Versions ML Kit (`image-labeling` 17.0.9, `text-recognition` 16.0.1) : la page des versions de
   Google n'était pas joignable depuis l'environnement de développement ; à confirmer au premier
   build EAS.
3. Faut-il aussi passer « à vérifier » les numéros tapés **sans** total (anciennes versions) ?
   Plus sûr, mais les participations des clients 1.2.x attendraient alors l'équipe.
4. Le cadre de l'enseigne sur la photo de la story (version web du lot 17) n'existe pas dans les
   applications : à prévoir (composition d'image native) si souhaité.
5. Quand toutes les applications seront en 1.3.0 ou plus : supprimer les routes `photo-check` et
   `ticket-photo`, `photo-check.ts`, `ticket-read.ts` (partie IA) et la dépendance
   `@anthropic-ai/sdk`.
