# Lot 29 — Nettoyage de l'application client

**Demande** (propriétaire, 29/11) : rendre le code de l'application client (`apps/mobile`) plus
lisible et mieux testé, **sans aucun changement visible ni de comportement** pour les clients.
ADR 0037.

## Ce qui est construit

| Étape | Contenu |
|---|---|
| 1 | **Tests de rendu** : Vitest à deux projets (`unit` dans Node, `components` dans jsdom avec Testing Library et react-native-web) ; simulations communes (`src/test/setup.ts`), enseigne de test (`src/test/tenant.ts`) |
| 2 | **Articles offerts** : une seule règle (`src/cart/gifts.ts` : `giftUnitsByLine`, `orderLineGiftUnits`, `linePriceLabel`) et un seul affichage (`LinePrice`), pour le panier, le récapitulatif et le suivi ; tests |
| 3 | **Récapitulatif** (904 → 195 lignes) : `src/checkout/` (`OrderLines`, `Totals`, `PromoField`, `GiftsBox`, `CheckoutRewards`, `PaymentMethodSection`, `ContactForm`, `Issues`, `useCheckoutQuote`, `useCheckoutContact`, `refusals.ts`) ; tests de `GiftsBox`, `PromoField` et des refus |
| 4 | **Barre d'onglets** : bouton central sorti dans `src/components/tabs/OrderButton` ; tests (libellé, pastille, « 99+ », libellé d'accessibilité avec le nombre d'articles) |
| 5 | **Accueil** (536 → 103 lignes) : `src/home/` (`HomeHeader`, `ClubStrip`, `PickupRow`, `Hero`, `HeroVisual`, `Categories`, `ClubRewards`, `FarewellCard`) |
| 6 | **Fiche produit** (437 → 171 lignes) : `src/product/` (`OptionGroupCard`, `StepButton`, `QuantityStepper`, `ProductPhoto`, `NoteCard`, `AllergensCard`, `groupHint`) ; tests |
| 7 | **Ambassadeur** (560 → 63 lignes) : `src/ambassador/` (`useAmbassadorFlow`, `IntroStep`, `TicketStep`, `PhotoStep`, `StoryStep`, `SentStep`, `AmbassadorProgress`, `TicketBadge`) ; tests de `TicketStep` |

Tests de l'application : 113 → 166 (137 purs, 29 de rendu).

## Vérification

- `pnpm format:check && pnpm lint && pnpm typecheck && pnpm test` à la racine.
- Export web (recette, enseigne `chickenstreet`, 390 × 844) avant et après le lot, captures
  comparées pixel par pixel : accueil, Ma carte, Commandes, Compte, ambassadeur, Commander, la
  carte, deux fiches produit, panier et récapitulatif avec un article. Identiques, hors l'heure du
  créneau « Dès que possible » et quelques pixels du décodage d'une photo (présents aussi entre
  deux captures de la même version).

## Mise en production

Rien de particulier : aucun changement de contrat, de serveur ni de base. Le site client et les
applications peuvent être republiés avec la prochaine version ; rien n'impose de le faire pour ce
lot.
