# ADR 0031 — Proposition de design de l'application client

- Statut : acceptée (29 novembre 2026, « go design » du propriétaire) ; proposée le 28 novembre 2026
- Liens : maquette du propriétaire (trois puis quatre écrans : Accueil, Mon QR, Ma commande, Mon
  compte) ; branche locale `design-proposition` ; aperçu web sur l'alias EAS Hosting `design`
  (recette uniquement).

## Contexte

Le propriétaire a demandé une refonte visuelle de l'application client, à comparer avec l'actuelle,
en gardant l'identité de chaque enseigne (couleur, logo, damier). Aucun changement d'API, de contrat
ni de dépendance native n'est permis.

## Décisions

- **Navigation à cinq onglets** (deuxième tour, comparaison McDonald's / Burger King) : Accueil,
  Commander (parcours de commande existant), Ma carte (sans club : masqué), Commandes, Compte
  (libellé court ; l'écran reste « Mon compte »). Avantages reste hors de la barre. Le suivi d'une
  commande allume « Commandes ». L'onglet actif porte une pastille de la couleur de l'enseigne.
- **Police d'affichage** : Anton (`@expo-google-fonts/anton`, chargée par `expo-font`, déjà présent)
  réservée au titre du produit à la une (et son prix), aux grands chiffres (points, numéro de
  commande) et aux titres d'écran (`displayText`). Partout ailleurs (`titleStyle`, `strongText`) :
  police système en gras, casse normale.
- **Accueil** : en-tête compact au logo centré ; bandeau sombre du club (membre : club, points,
  « Salut … › » vers Ma carte ; visiteur : « Rejoins le club · N points offerts › ») ; ligne de
  retrait (mode du panier · ville du restaurant, « Changer › ») ; produit à la une posé sur la
  couleur de l'enseigne, sans cadre ; carrousel « La carte » des catégories (photo du premier
  produit), qui ouvre la carte sur la catégorie (paramètre `category` de l'écran carte).
- **Primitives** dans `components/ui/` : échelles (`space`, `radius`), ombre douce, `Card`, `Ticket`
  (ticket perforé à talon), `ListRow`, `ScreenTitle`, `SectionHeader`. Les couleurs viennent
  uniquement de la palette (`pageBackground` = gris neutre `surface`, cartes sur `background`, bloc
  sombre = `text`, accent sur fond sombre = couleur de l'enseigne si contraste ≥ 4,5).
- **Ticket de commande** : numéro « N°042 », statut, talon « Comptoir retrait » + restaurant. Le nom
  du restaurant et les points annoncés par le devis sont mémorisés sur l'appareil avec la commande
  (`SavedOrder`, facultatifs) : aucun champ ajouté au suivi côté serveur.
- **Produit à la une** de l'accueil : premier produit mis en avant avec photo, sinon premier produit
  disponible avec photo (`heroProduct`, testé).

- **Choix du restaurant** (« Où veux-tu commander ? ») : mode en tête, « Autour de moi »
  (expo-location, autorisation au premier plan demandée au geste), adresse ou ville tapée, ou la
  liste ; tri par distance à vol d'oiseau. Ajouts d'API rétrocompatibles : `RestaurantDto.latitude`
  / `longitude` (null par défaut côté contrat) et `GET /v1/tenants/:sous-domaine/geo/search?scope=place`
  (rue ou ville, sans filtre « numéro et rue »), en cache 5 min. Le client ne parle qu'à l'API
  (ADR 0002) ; sans ces ajouts déployés, pas de distance et la recherche de ville ne trouve rien.
- **Suivi** : frise Commande envoyée → Acceptée par le restaurant → En préparation → Prête à
  retirer (→ En livraison) → Récupérée, calculée à partir des seuls statuts existants
  (`packages/core/src/status.ts`) et de l'historique ; aucun statut ajouté.

## Conséquences

- Toutes les enseignes adoptent la police et la navigation si la proposition est retenue.
- « Mon restaurant favori » de la maquette devient « Mon restaurant » (restaurant choisi au panier) :
  la notion de favori n'existe pas. « Mes notifications » n'apparaît que sur iOS et Android (bons
  plans à proximité).
