import AsyncStorage from '@react-native-async-storage/async-storage';

/** Commandes passées sur cet appareil, avec leur jeton de suivi (jamais envoyé ailleurs qu'à l'API). */
export interface SavedOrder {
  readonly orderId: string;
  readonly number: number;
  readonly accessToken: string;
  readonly createdAt: string;
  /** Panier de la commande (JSON), pour « Commander comme la dernière fois ». */
  readonly cart?: string;
  /** Libellé court des articles (« 2 × Bills Original, Frites »). */
  readonly summary?: string;
  /** Nom du restaurant, pour le talon « Comptoir retrait » du ticket. */
  readonly restaurantName?: string;
  /** Points annoncés par le devis du serveur au moment de la commande (membre du club). */
  readonly pointsEarned?: number;
}

const key = (subdomain: string) => `orders:${subdomain}`;
const MAX_KEPT = 20;

export async function listSavedOrders(subdomain: string): Promise<SavedOrder[]> {
  try {
    const raw = await AsyncStorage.getItem(key(subdomain));
    const data: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(data)
      ? data.filter(
          (o): o is SavedOrder =>
            typeof o === 'object' &&
            o !== null &&
            typeof (o as SavedOrder).orderId === 'string' &&
            typeof (o as SavedOrder).accessToken === 'string' &&
            typeof (o as SavedOrder).number === 'number',
        )
      : [];
  } catch {
    return [];
  }
}

export async function saveOrder(subdomain: string, order: SavedOrder): Promise<void> {
  const all = await listSavedOrders(subdomain);
  // Réouverte depuis l'historique : on garde ce que l'appareil savait déjà (panier, points).
  const known = all.find((o) => o.orderId === order.orderId);
  const list = all.filter((o) => o.orderId !== order.orderId);
  await AsyncStorage.setItem(
    key(subdomain),
    JSON.stringify([{ ...known, ...order }, ...list].slice(0, MAX_KEPT)),
  );
}

export async function findSavedOrder(
  subdomain: string,
  orderId: string,
): Promise<SavedOrder | null> {
  return (await listSavedOrders(subdomain)).find((o) => o.orderId === orderId) ?? null;
}
