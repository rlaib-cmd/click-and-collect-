/** Réglage local d'un élément de la carte (tel que lu au back-office). */
export interface StoredOverride {
  readonly kind: 'category' | 'product';
  readonly itemId: string;
  readonly hidden: boolean;
}

/** Déplace `id` d'un cran (vers le haut : -1, vers le bas : +1) ; null si impossible. */
export function moveItem(ids: readonly string[], id: string, delta: -1 | 1): string[] | null {
  const from = ids.indexOf(id);
  const to = from + delta;
  if (from < 0 || to < 0 || to >= ids.length) return null;
  const next = [...ids];
  next.splice(from, 1);
  next.splice(to, 0, id);
  return next;
}

/**
 * Réglages à envoyer après un déplacement (lot 27) : un rang pour chaque élément du groupe (les
 * rangs de Splash360 ne se mélangent pas aux nôtres), masquage conservé, mise en avant non envoyée
 * (gardée par le serveur).
 */
export function orderOverrides(
  kind: StoredOverride['kind'],
  orderedIds: readonly string[],
  stored: readonly StoredOverride[],
) {
  return orderedIds.map((itemId, position) => ({
    kind,
    itemId,
    hidden: stored.some((o) => o.kind === kind && o.itemId === itemId && o.hidden),
    position,
  }));
}
