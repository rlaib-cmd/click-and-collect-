# ADR 0037 — Nettoyage de l'application client : écrans découpés et tests de rendu

- Statut : Acceptée
- Date : 29/11/2026
- Lot : 29

## Contexte

Quatre écrans de l'application client (`apps/mobile`) étaient devenus trop longs pour être relus
et modifiés sans risque : le récapitulatif (`checkout.tsx`, environ 900 lignes), l'accueil
(`(tabs)/index.tsx`, 540), l'ambassadeur (`ambassadeur.tsx`, 560) et la fiche produit
(`p/[productId].tsx`, 440). Le calcul des articles offerts par ligne (lot 28) existait en trois
exemplaires (récapitulatif, panier, suivi de commande). Les tests de l'application ne couvraient
que les modules TypeScript purs, exécutés dans Node : aucun composant n'était rendu.

Le propriétaire (29/11) demande un nettoyage **sans aucun changement visible ni de comportement**
pour les clients : mêmes rendus, styles, textes, libellés et rôles d'accessibilité.

## Décision

**Découpage par écran, dans des dossiers de fonctionnalité** (l'écran de `src/app/` ne garde que
la composition et l'état propre à l'écran) :

- `src/checkout/` : `OrderLines`, `Totals`, `PromoField`, `GiftsBox` (cadeaux du membre, sans
  accès direct aux fournisseurs : tout arrive en propriétés) et `CheckoutRewards` (qui le relie au
  panier et au club), `PaymentMethodSection`, `ContactForm` (`Field`, `Toggle`), `Issues` ; hooks
  `useCheckoutQuote` (demande de devis, refus de cadeau ou de code promo corrigés d'eux-mêmes) et
  `useCheckoutContact` (coordonnées gardées et préremplies) ; fonctions pures `refusals.ts`.
- `src/home/` : `HomeHeader`, `ClubStrip`, `PickupRow`, `Hero` / `HeroVisual`, `Categories`,
  `ClubRewards`, `FarewellCard`.
- `src/product/` : `OptionGroupCard` (radio, case à cocher ou compteur par option),
  `StepButton` / `QuantityStepper`, `ProductPhoto`, `NoteCard`, `AllergensCard` ; `groupHint` pur.
- `src/ambassador/` : `useAmbassadorFlow` (état et actions du parcours), un composant par étape
  (`IntroStep`, `TicketStep`, `PhotoStep`, `StoryStep`, `SentStep`), `AmbassadorProgress`,
  `TicketBadge`.
- Bouton central « Commander » sorti de la barre d'onglets : `src/components/tabs/OrderButton`
  (nombre d'articles reçu en propriété).

**Une seule règle des articles offerts** : `src/cart/gifts.ts` (`giftUnitsByLine` pour le panier
et le devis, `orderLineGiftUnits` pour le suivi, `linePriceLabel`) et un seul affichage,
`components/LinePrice` (« Offert », « dont 1 offert »), utilisés par le panier, le récapitulatif et
le suivi.

Les styles sont recopiés à l'identique (mêmes valeurs, même ordre de fusion) ; les styles communs
à plusieurs blocs d'un écran sont regroupés dans un `styles.ts` du dossier. Aucun contrat, aucun
texte (`packages/i18n`), aucun code serveur ne change. Les requêtes restent faites aux mêmes
endroits (par exemple le catalogue des cadeaux de l'accueil reste chargé par l'écran).

**Tests de rendu des composants** : Vitest a deux projets (`apps/mobile/vitest.config.ts`) :

- `unit` : `src/**/*.test.ts`, dans Node, comme avant ;
- `components` : `src/**/*.test.tsx`, dans jsdom avec `@testing-library/react`, `react-native`
  remplacé par `react-native-web` (déjà utilisé par l'export web d'Expo), variantes `*.web.*`
  choisies d'abord, `react-native-svg` pris dans son entrée web (le registre d'images de Metro,
  absent hors du bundler, est remplacé par un module vide). `expo-router`, `expo-image`,
  `react-native-safe-area-context` et AsyncStorage sont simulés dans `src/test/setup.ts` ;
  l'enseigne vient de `src/test/tenant.ts` (`vi.mock('@/tenant/TenantProvider', …)`).

`pnpm --filter mobile test` lance les deux. Dépendances de test ajoutées (JavaScript seulement) :
`@testing-library/react`, `@testing-library/dom`, `jsdom`, `@types/react-dom`, aux versions du
back-office.

Les composants testés reçoivent leurs données en propriétés quand un fournisseur serait lourd à
monter (`GiftsBox`, `OrderButton`, `TicketStep`, `OptionGroupCard`, `LinePrice`, `PromoField`).

## Conséquences

- Chaque écran tient en moins de 200 lignes ; chaque fichier extrait en moins de 300.
- Les tests de rendu vérifient ce que react-native-web produit réellement : libellés et rôles
  d'accessibilité, `aria-disabled`, textes. react-native-web ne traduit pas `accessibilityState`
  (coché, sélectionné) : ces états ne sont pas vérifiables par ces tests, seulement sur appareil.
- Ces tests ne remplacent pas un essai sur iOS et Android : seul le rendu web est exercé.
- Vérification du lot : captures de l'export web (390 × 844) avant et après, comparées pixel par
  pixel : identiques, hors l'heure du créneau « Dès que possible » et le décodage d'une photo.
