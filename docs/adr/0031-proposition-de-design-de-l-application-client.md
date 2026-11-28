# ADR 0031 — Proposition de design de l'application client

- Statut : proposée (28 novembre 2026), en attente de l'avis du propriétaire
- Liens : maquette du propriétaire (trois puis quatre écrans : Accueil, Mon QR, Ma commande, Mon
  compte) ; branche locale `design-proposition` ; aperçu web sur l'alias EAS Hosting `design`
  (recette uniquement).

## Contexte

Le propriétaire a demandé une refonte visuelle de l'application client, à comparer avec l'actuelle,
en gardant l'identité de chaque enseigne (couleur, logo, damier). Aucun changement d'API, de contrat
ni de dépendance native n'est permis.

## Décisions

- **Navigation à quatre onglets** : Accueil, Mon QR (sans club : masqué), Commandes, Mon compte.
  Avantages et le parcours de commande restent des écrans du navigateur d'onglets, hors de la barre :
  le parcours allume « Accueil », le suivi d'une commande allume « Commandes ». L'onglet actif porte
  une pastille de la couleur de l'enseigne.
- **Police d'affichage** : Anton (`@expo-google-fonts/anton`, chargée par `expo-font`, déjà présent)
  pour les titres, les grands chiffres et les boutons, via `titleStyle` / `displayText`. Le texte
  courant garde la police système.
- **Primitives** dans `components/ui/` : échelles (`space`, `radius`), ombre douce, `Card`, `Ticket`
  (ticket perforé à talon), `ListRow`, `ScreenTitle`, `SectionHeader`. Les couleurs viennent
  uniquement de la palette (`pageBackground` = gris neutre `surface`, cartes sur `background`, bloc
  sombre = `text`, accent sur fond sombre = couleur de l'enseigne si contraste ≥ 4,5).
- **Ticket de commande** : numéro « N°042 », statut, talon « Comptoir retrait » + restaurant. Le nom
  du restaurant et les points annoncés par le devis sont mémorisés sur l'appareil avec la commande
  (`SavedOrder`, facultatifs) : aucun champ ajouté au suivi côté serveur.
- **Produit à la une** de l'accueil : premier produit mis en avant avec photo, sinon premier produit
  disponible avec photo (`heroProduct`, testé).

## Conséquences

- Toutes les enseignes adoptent la police et la navigation si la proposition est retenue.
- « Mon restaurant favori » de la maquette devient « Mon restaurant » (restaurant choisi au panier) :
  la notion de favori n'existe pas. « Mes notifications » n'apparaît que sur iOS et Android (bons
  plans à proximité).
