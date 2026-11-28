'use client';

import { adminOrderSchema, alertsResponseSchema, type AdminOrder } from '@splash360/contracts';
import { messages } from '@splash360/i18n';
import Link from 'next/link';
import { useState } from 'react';
import { z } from 'zod';
import { OrderDrawer, orderTime as time } from '@/components/OrderDrawer';
import { restaurantsSchema } from '@/components/RestaurantPicker';
import { api, euros } from '@/lib/api';
import { useSession } from '@/lib/session';
import { useApi } from '@/lib/use-api';
import { LoadError } from '@/components/LoadError';

const t = messages.admin.orders;
const STATUS = messages.order.status;
const COLUMNS: { title: string; statuses: AdminOrder['status'][] }[] = [
  { title: t.new, statuses: ['paid', 'confirmed'] },
  { title: t.inProgress, statuses: ['accepted', 'preparing'] },
  { title: t.ready, statuses: ['ready', 'out_for_delivery'] },
];
const ACTIVE = COLUMNS.flatMap((c) => c.statuses).join(',');

// Schémas stables (audit du 25/11, F01) : jamais recréés pendant le rendu.
const ordersListSchema = z.object({ orders: z.array(adminOrderSchema) });
const alertsSchema = alertsResponseSchema;
const ORDERS_REFRESH_MS = 15_000;
const ALERTS_REFRESH_MS = 30_000;

/** Tableau des commandes (rafraîchi toutes les 15 s, onglet visible). */
export default function OrdersPage() {
  const { auth } = useSession();
  // Cadences validées par l'audit du 25/11 : commandes 15 s, alertes 30 s, restaurants à l'ouverture.
  const orders = useApi(`/orders?status=${ACTIVE}`, ordersListSchema, ORDERS_REFRESH_MS);
  const alerts = useApi('/alerts', alertsSchema, ALERTS_REFRESH_MS);
  const restaurants = useApi('/restaurants', restaurantsSchema);
  const [selected, setSelected] = useState<string | null>(null);

  const togglePause = async (id: string, paused: boolean) => {
    await api(auth, `/restaurants/${id}/pause`, z.undefined(), {
      method: 'POST',
      body: { paused },
    });
    await restaurants.reload();
  };

  return (
    <div className="stack">
      <LoadError
        error={orders.error ?? alerts.error ?? restaurants.error}
        onRetry={() => {
          void orders.reload();
          void alerts.reload();
          void restaurants.reload();
        }}
      />
      <header className="row between">
        <h1>{messages.admin.nav.orders}</h1>
        <nav className="filters" aria-label={messages.admin.nav.orders}>
          <Link href="/commandes" aria-current="page">
            {t.tabs.live}
          </Link>
          <Link href="/commandes/historique">{t.tabs.history}</Link>
        </nav>
        <div className="row">
          {restaurants.data?.restaurants.map((r) => (
            <button
              key={r.id}
              type="button"
              className={r.status === 'paused' ? 'danger' : ''}
              onClick={() => void togglePause(r.id, r.status !== 'paused')}
            >
              {restaurants.data && restaurants.data.restaurants.length > 1 ? `${r.name} · ` : ''}
              {r.status === 'paused' ? t.resume : t.pause}
            </button>
          ))}
        </div>
      </header>

      {restaurants.data?.restaurants.some((r) => r.status === 'paused') ? (
        <p className="banner danger" role="status">
          {t.paused}
        </p>
      ) : null}
      {alerts.data && alerts.data.posToCancel.length > 0 ? (
        <div className="banner warning" role="alert">
          {t.posToCancel(alerts.data.posToCancel.map((a) => a.number))}
        </div>
      ) : null}
      {alerts.data && alerts.data.alerts.length > 0 ? (
        <div className="banner warning" role="alert">
          {t.alert(alerts.data.alerts.length)}{' '}
          {alerts.data.alerts.map((a) => (
            <button
              key={a.orderId}
              type="button"
              className="link"
              title={a.lastError ?? undefined}
              onClick={() =>
                void api(auth, `/orders/${a.orderId}/dispatch-retry`, z.undefined(), {
                  method: 'POST',
                }).then(alerts.reload)
              }
            >
              {t.retry} n° {a.number}
            </button>
          ))}
        </div>
      ) : null}

      <div className="board">
        {COLUMNS.map((col) => {
          const list = orders.data?.orders.filter((o) => col.statuses.includes(o.status)) ?? [];
          return (
            <section key={col.title} className="column" aria-label={col.title}>
              <h2>
                {col.title} <span className="badge">{list.length}</span>
              </h2>
              {list.length === 0 ? <p className="muted">{t.empty}</p> : null}
              {list.map((o) => (
                <button
                  key={o.id}
                  type="button"
                  className={`order-card ${selected === o.id ? 'selected' : ''}`}
                  onClick={() => setSelected(o.id)}
                >
                  <span className="row between">
                    <strong>n° {o.number}</strong>
                    <span>{t.for(time(o.estimatedAt))}</span>
                  </span>
                  <span className="row between muted">
                    <span>
                      {o.mode === 'pickup' ? t.pickup : t.delivery} · {t.items(o.itemCount)}
                    </span>
                    <span>{euros(o.totalCents)}</span>
                  </span>
                  <span>{o.customerName}</span>
                  <span className="status">{STATUS[o.status]}</span>
                  {o.paymentMethod === 'on_site' ? (
                    <span className="badge">{t.toCollect}</span>
                  ) : null}
                  {o.posPhase ? (
                    <span className={o.posPhase === 'failed' ? 'badge blocked' : 'badge'}>
                      {t.pos[o.posPhase]}
                    </span>
                  ) : null}
                </button>
              ))}
            </section>
          );
        })}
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
