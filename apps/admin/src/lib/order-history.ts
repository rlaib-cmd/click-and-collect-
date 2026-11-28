/** Filtres de l'historique des commandes (lot 27), tels que saisis. */
export interface HistoryFilters {
  readonly q: string;
  readonly status: string;
  readonly restaurantId: string;
  readonly from: string;
  readonly to: string;
}

/** Chemin de GET /v1/admin/orders pour l'historique : seuls les filtres remplis sont envoyés. */
export function historyPath(f: HistoryFilters, page: number): string {
  const params = new URLSearchParams({ sort: 'recent' });
  const q = f.q.trim();
  if (q) params.set('q', q.slice(0, 100));
  if (f.status) params.set('status', f.status);
  if (f.restaurantId) params.set('restaurantId', f.restaurantId);
  if (f.from) params.set('from', f.from);
  if (f.to) params.set('to', f.to);
  if (page > 0) params.set('page', String(page));
  return `/orders?${params.toString()}`;
}
