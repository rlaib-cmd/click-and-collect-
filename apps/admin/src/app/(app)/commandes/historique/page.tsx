'use client';

import { adminOrdersPageSchema, orderStatusSchema } from '@splash360/contracts';
import { messages } from '@splash360/i18n';
import Link from 'next/link';
import { useState, type FormEvent } from 'react';
import { LoadError } from '@/components/LoadError';
import { OrderDrawer, orderDateTime } from '@/components/OrderDrawer';
import { restaurantsSchema } from '@/components/RestaurantPicker';
import { euros } from '@/lib/api';
import { historyPath, type HistoryFilters } from '@/lib/order-history';
import { useApi } from '@/lib/use-api';

const t = messages.admin.orders;
const STATUS = messages.order.status;
const STATUSES = orderStatusSchema.options;

const EMPTY: HistoryFilters = { q: '', status: '', restaurantId: '', from: '', to: '' };

/** Historique des commandes (lot 27) : recherche, filtres, pages ; détail et remboursement. */
export default function OrderHistoryPage() {
  const [draft, setDraft] = useState<HistoryFilters>(EMPTY);
  const [filters, setFilters] = useState<HistoryFilters>(EMPTY);
  const [page, setPage] = useState(0);
  const [selected, setSelected] = useState<string | null>(null);
  const orders = useApi(historyPath(filters, page), adminOrdersPageSchema);
  const restaurants = useApi('/restaurants', restaurantsSchema);
  const list = orders.data?.orders ?? [];
  const restaurantName = (id: string) =>
    restaurants.data?.restaurants.find((r) => r.id === id)?.name ?? '';

  const search = (e: FormEvent) => {
    e.preventDefault();
    setPage(0);
    setFilters(draft);
  };

  return (
    <div className="stack">
      <LoadError error={orders.error} onRetry={() => void orders.reload()} />
      <header className="row between">
        <h1>{t.historyTitle}</h1>
        <nav className="filters" aria-label={messages.admin.nav.orders}>
          <Link href="/commandes">{t.tabs.live}</Link>
          <Link href="/commandes/historique" aria-current="page">
            {t.tabs.history}
          </Link>
        </nav>
      </header>

      <form className="card row wrap" onSubmit={search} aria-label={t.searchLabel}>
        <input
          type="search"
          aria-label={t.searchLabel}
          placeholder={t.search}
          value={draft.q}
          maxLength={100}
          onChange={(e) => setDraft({ ...draft, q: e.target.value })}
          style={{ minWidth: 260 }}
        />
        <select
          aria-label={t.statusFilter}
          value={draft.status}
          onChange={(e) => setDraft({ ...draft, status: e.target.value })}
        >
          <option value="">{t.allStatuses}</option>
          {STATUSES.map((s) => (
            <option key={s} value={s}>
              {STATUS[s]}
            </option>
          ))}
        </select>
        {restaurants.data && restaurants.data.restaurants.length > 1 ? (
          <select
            aria-label={t.restaurantFilter}
            value={draft.restaurantId}
            onChange={(e) => setDraft({ ...draft, restaurantId: e.target.value })}
          >
            <option value="">{t.allRestaurants}</option>
            {restaurants.data.restaurants.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
              </option>
            ))}
          </select>
        ) : null}
        <label className="inline">
          {t.from}
          <input
            type="date"
            value={draft.from}
            max={draft.to || undefined}
            onChange={(e) => setDraft({ ...draft, from: e.target.value })}
          />
        </label>
        <label className="inline">
          {t.to}
          <input
            type="date"
            value={draft.to}
            min={draft.from || undefined}
            onChange={(e) => setDraft({ ...draft, to: e.target.value })}
          />
        </label>
        <button type="submit" className="primary">
          {t.searchButton}
        </button>
      </form>

      <div className="table-box">
        <table>
          <thead>
            <tr>
              <th scope="col">{t.number}</th>
              <th scope="col">{t.placedAt}</th>
              <th scope="col">{t.customer}</th>
              <th scope="col">{t.mode}</th>
              <th scope="col">{t.statusFilter}</th>
              <th scope="col" className="num">
                {t.amount}
              </th>
            </tr>
          </thead>
          <tbody>
            {orders.data && list.length === 0 ? (
              <tr>
                <td colSpan={6} className="muted">
                  {t.noResult}
                </td>
              </tr>
            ) : null}
            {list.map((o) => (
              <tr
                key={o.id}
                className={selected === o.id ? 'selected' : undefined}
                style={{ cursor: 'pointer' }}
                onClick={() => setSelected(o.id)}
              >
                <td>
                  <button type="button" className="link" onClick={() => setSelected(o.id)}>
                    n° {o.number}
                  </button>
                </td>
                <td>
                  {orderDateTime(o.createdAt)}
                  {restaurants.data && restaurants.data.restaurants.length > 1 ? (
                    <div className="muted">{restaurantName(o.restaurantId)}</div>
                  ) : null}
                </td>
                <td>{o.customerName}</td>
                <td>{o.mode === 'pickup' ? t.pickup : t.delivery}</td>
                <td>{STATUS[o.status]}</td>
                <td className="num">{euros(o.totalCents)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="row between">
        <button type="button" disabled={page === 0} onClick={() => setPage((p) => p - 1)}>
          {t.previous}
        </button>
        <span className="muted">{t.page(page + 1)}</span>
        <button
          type="button"
          disabled={!orders.data?.hasMore}
          onClick={() => setPage((p) => p + 1)}
        >
          {t.next}
        </button>
      </div>

      {selected ? (
        <OrderDrawer
          id={selected}
          onClose={() => setSelected(null)}
          onChange={() => void orders.reload()}
        />
      ) : null}
    </div>
  );
}
