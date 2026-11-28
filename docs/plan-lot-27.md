# Lot 27 — Back-office complet

**Demande** (propriétaire, « Go lot 27 ») : combler les manques relevés par l'audit du
back-office — restaurants créés et modifiés sans SQL, historique et recherche des commandes,
documents légaux modifiables et versionnés, ordre de la carte, codes promo modifiables,
enseigne modifiable, tableau de bord par restaurant, tableau de bord Stripe, nettoyage.
Décisions : ADR 0033.

## Ce qui est construit

| Étape | Contenu |
|---|---|
| 1 | **Restaurants** : `RestaurantStore.create/update/remove` (réglages par défaut à la création, suppression refusée s'il y a des commandes), `listByTenant(…, { includeClosed })` ; `canEditRestaurantField` (core) ; routes `POST /restaurants` (`platform`), `PATCH /restaurants/:id` (`restaurants.settings`, champ par champ), `DELETE /restaurants/:id` (`platform`), `GET /restaurants?all=1`, `GET /geocode` ; page « Restaurants » (liste, création, modification, fermeture, réouverture, suppression, position depuis l'adresse, contrôle sur la carte) ; nav « Horaires et commande » pour l'ancienne page Réglages ; `docs/mise-en-production.md` |
| 2 | **Historique** : `listOrders` (recherche numéro, nom, e-mail, téléphone ; période ; tri récent ; pages) ; `GET /orders?sort=recent&q&from&to&page` (`hasMore`) ; onglet « Historique » avec filtres, volet de détail partagé (`components/OrderDrawer.tsx`), remboursement possible sur une commande remise |
| 3 | **Documents légaux** : migration `20261202000000_legal_documents.sql` (`legal_document_versions`, ajout seul) et test pgTAP ; `nextDocumentVersion`, `consentVersions`, `DEFAULT_DOCUMENT_VERSIONS` (core) ; `LegalDocumentStore` ; `GET /legal/documents`, `PUT /legal/documents/:kind` ; `GET /v1/tenants/:s/legal` enrichi (`documents`, `text` conservé) ; inscription au club avec les versions publiées ; page « Documents légaux », lien depuis le studio ; écran « Informations légales » de l'application (versions « JJ/MM/AAAA (2) ») |
| 4 | **Carte** : rang absent = conservé (masquer n'efface plus l'ordre) ; ordre et mise en avant sous `menu.manage` ; boutons monter/descendre, rang donné à tout le groupe ; aperçu dans l'ordre réglé |
| 5 | **Codes promo** : `promoEditProblem`, `canDeletePromo` (core) ; `updatePromo` / `deletePromo` atomiques ; `PUT /promos/:id`, `DELETE /promos/:id` ; modification et suppression dans la page |
| 6 | **Enseigne** : nom et identifiant Splash360 modifiables (`PATCH /tenants/:id`, conflit si identifiant pris) ; **tableau de bord** filtré par restaurant |
| 7 | **Stripe** : `PaymentGateway.createDashboardLink` (tableau de bord complet → dashboard.stripe.com ; Express → `accounts.createLoginLink`), `POST /restaurants/:id/stripe/dashboard` (`payments`) ; bouton sur la page Paiement |
| 8 | **Nettoyage** : `GET/PUT /v1/admin/theme` retirées ; libellé « Tester les accès Splash360 du serveur » |

## Routes ajoutées ou modifiées (`/v1/admin`)

| Route | Droit |
|---|---|
| `GET /restaurants?all=1` (fermés compris, fiche complète) | `orders` (+ `restaurants.settings` pour `all`) |
| `POST /restaurants` | `platform` |
| `PATCH /restaurants/:id` | `restaurants.settings` ; `splash360Id` et `status` : `platform` |
| `DELETE /restaurants/:id` | `platform` |
| `GET /geocode?q=` | `restaurants.settings` |
| `GET /orders?sort=recent&q=&from=&to=&page=` | `orders` |
| `GET /legal/documents`, `PUT /legal/documents/:kind` | `design` |
| `GET/PUT /legal` (compatibilité ; le `PUT` publie les conditions générales) | `design` |
| `PUT /restaurants/:id/menu/overrides` : rang et mise en avant | `menu.manage` (pause : `menu.pause`) |
| `PUT /promos/:id`, `DELETE /promos/:id` | `promos` |
| `PATCH /tenants/:id` : `name`, `splash360Id` en plus | `platform` |
| `POST /restaurants/:id/stripe/dashboard` | `payments` |
| `GET/PUT /theme` | retirées |

## Vérifications

- Core : droits de modification d'un restaurant par rôle et par champ ; versions de documents
  (date, `.2`, `.3`, jour du texte d'attente) et versions enregistrées à l'inscription ;
  modification d'un code utilisé ou non, plafond sous les utilisations, suppression.
- API : création, modification, fermeture, réouverture, suppression (avec et sans commande),
  géocodage, cloisonnement des enseignes (`restaurants-admin.test.ts`) ; historique : recherche,
  statut, période, pages, autre enseigne (`orders-history.test.ts`) ; documents légaux,
  compatibilité de `/legal`, versions à l'inscription (`legal-documents.test.ts`) ; ordre de la
  carte suivi par l'application, rang gardé au masquage, droits de l'équipier
  (`menu-order.test.ts`) ; codes promo (`promo.test.ts`) ; enseigne et tableau de bord
  (`tenant-edit.test.ts`) ; tableau de bord Stripe (`payments/dashboard.test.ts`).
- Back-office : saisie de la fiche (coordonnées, payload), chemin de l'historique, déplacements
  de la carte.
- Postgres : fiches restaurant, suppression refusée avec commandes, historique, rang conservé,
  codes promo atomiques, enseigne (conflit d'identifiant), versions de documents concurrentes ;
  pgTAP `legal_document_versions_test.sql`.

## Ce qui reste (à décider par le propriétaire)

- Limite « une fois par client » des codes promo réglable (aujourd'hui fixe, contrainte de base).
- Publication des documents légaux réservée au propriétaire plutôt qu'au gérant (droit `design`).
- Les textes juridiques eux-mêmes restent à fournir par chaque enseigne (aucun texte inventé).
