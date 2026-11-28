'use client';

import { adminOrderDetailSchema, type AdminOrderDetail } from '@splash360/contracts';
import { can } from '@splash360/core';
import { messages } from '@splash360/i18n';
import { useState } from 'react';
import { z } from 'zod';
import { api, euros, toCents } from '@/lib/api';
import { useSession } from '@/lib/session';
import { useApi } from '@/lib/use-api';

const t = messages.admin.orders;
const STATUS = messages.order.status;
const DETAIL_REFRESH_MS = 10_000;

const NEXT: Record<
  string,
  ('accepted' | 'preparing' | 'ready' | 'out_for_delivery' | 'completed')[]
> = {
  paid: ['accepted', 'preparing'],
  confirmed: ['accepted', 'preparing'],
  accepted: ['preparing', 'ready'],
  preparing: ['ready'],
  ready: ['out_for_delivery', 'completed'],
  out_for_delivery: ['completed'],
};

const ACTORS: Record<string, string> = {
  customer: 'client',
  stripe: 'Stripe',
  pos: 'caisse',
  system: 'automatique',
};
const actor = (a: string) => ACTORS[a] ?? (a.startsWith('staff:') ? 'équipe' : a);

/** Heure à Paris (« 12:30 »). */
export const orderTime = (iso: string) =>
  new Date(iso).toLocaleTimeString('fr-FR', {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Europe/Paris',
  });

/** Date et heure à Paris (« 24/11/2026 12:30 »), pour l'historique. */
export const orderDateTime = (iso: string) =>
  new Date(iso).toLocaleString('fr-FR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Europe/Paris',
  });
const time = orderDateTime;

/**
 * Détail d'une commande (tableau et historique, lot 27) : avancement, client, lignes, remboursement
 * (droit `orders.refund`, y compris pour une commande remise), historique.
 */
export function OrderDrawer({
  id,
  onClose,
  onChange,
}: {
  id: string;
  onClose: () => void;
  onChange: () => void;
}) {
  const { auth, me } = useSession();
  // Volet de détail : lu seulement pendant qu'il est ouvert.
  const detail = useApi(`/orders/${id}`, adminOrderDetailSchema, DETAIL_REFRESH_MS);
  const [refund, setRefund] = useState('');
  const [error, setError] = useState<string | null>(null);
  const o = detail.data;
  if (!o) return null;

  const act = async (status: string) => {
    if (status === 'cancelled' && !window.confirm(t.confirmCancel)) return;
    try {
      await api(auth, `/orders/${id}/status`, z.object({ status: z.string() }), {
        method: 'POST',
        body: { status },
      });
      setError(null);
      await detail.reload();
      onChange();
    } catch (e) {
      setError(e instanceof Error ? e.message : messages.admin.common.error);
    }
  };

  const doRefund = async () => {
    try {
      await api(auth, `/orders/${id}/refund`, z.object({ ok: z.literal(true) }).loose(), {
        method: 'POST',
        body: { amountCents: toCents(refund), requestId: crypto.randomUUID() },
      });
      setRefund('');
      await detail.reload();
    } catch (e) {
      setError(e instanceof Error ? e.message : messages.admin.common.error);
    }
  };

  const nexts = (NEXT[o.status] ?? []).filter(
    (s) => o.mode === 'delivery' || s !== 'out_for_delivery',
  );
  const canRefund =
    can(me.role, 'orders.refund') &&
    o.refundedCents < o.totals.totalCents &&
    !['pending_payment', 'payment_failed', 'cancelled'].includes(o.status);

  return (
    <aside className="drawer" aria-label={`Commande n° ${o.number}`}>
      <header className="row between">
        <h2>Commande n° {o.number}</h2>
        <button type="button" className="link" onClick={onClose}>
          {messages.admin.common.cancel}
        </button>
      </header>
      <p className="status">{STATUS[o.status]}</p>
      <p>
        {o.mode === 'pickup' ? t.pickup : t.delivery} · {t.for(time(o.estimatedAt))}
      </p>
      <div className="row wrap">
        {nexts.map((s) => (
          <button key={s} type="button" className="primary" onClick={() => void act(s)}>
            {t.actions[s]}
          </button>
        ))}
        {!['completed', 'cancelled', 'refunded'].includes(o.status) ? (
          <button type="button" className="danger" onClick={() => void act('cancelled')}>
            {t.actions.cancelled}
          </button>
        ) : null}
      </div>
      {error ? (
        <p className="error" role="alert">
          {error}
        </p>
      ) : null}

      <h3>{t.customer}</h3>
      <p>
        {o.customer.name} · {o.customer.phone}
        <br />
        {o.customer.email ? <span className="muted">{o.customer.email}</span> : null}
        {o.deliveryAddress ? (
          <>
            <br />
            {o.deliveryAddress.label}
          </>
        ) : null}
      </p>

      <table>
        <tbody>
          {o.lines.map((l, i) => (
            <tr key={i}>
              <td>
                {l.quantity} × {l.name}
                {l.options.length ? <div className="muted">{l.options.join(', ')}</div> : null}
                {l.note ? <div className="note">« {l.note} »</div> : null}
                {l.discounts.map((d, j) => (
                  <div key={j} className="muted">
                    {t.lineDiscount(d.name, d.units)} : − {euros(d.cents)}
                  </div>
                ))}
              </td>
              <td className="num">{euros(l.totalCents)}</td>
            </tr>
          ))}
          {adjustmentRows(o).map((row, i) => (
            <tr key={`adj-${i}`}>
              <td className="muted">{row.label}</td>
              <td className="num">{row.value}</td>
            </tr>
          ))}
          <tr>
            <th>{t.total}</th>
            <th className="num">{euros(o.totals.totalCents)}</th>
          </tr>
        </tbody>
      </table>
      {o.refundedCents > 0 ? <p className="muted">{t.refunded(euros(o.refundedCents))}</p> : null}

      {canRefund ? (
        <div className="row wrap">
          <label className="inline">
            {t.refundAmount}
            <input
              inputMode="decimal"
              value={refund}
              onChange={(e) => setRefund(e.target.value)}
              placeholder={((o.totals.totalCents - o.refundedCents) / 100).toFixed(2)}
            />
          </label>
          <button type="button" disabled={!refund} onClick={() => void doRefund()}>
            {t.refund}
          </button>
        </div>
      ) : null}

      <h3>{t.history}</h3>
      <ol className="history">
        {o.history.map((h, i) => (
          <li key={i}>
            {time(h.at)} ·{' '}
            {(STATUS as Record<string, string>)[h.status] ?? t.posEvents[h.status] ?? h.status}
            {h.note ? ` : ${h.note}` : ''} <span className="muted">({actor(h.actor)})</span>
          </li>
        ))}
      </ol>
    </aside>
  );
}

/**
 * Détail du total : sous-total, frais, remises (cadeau, code promo, remise et frais des
 * promotions de catalogue de la caisse, lot 24 ; les remises d'articles sont sous leur ligne).
 * Seules les lignes non nulles sont affichées.
 */
function adjustmentRows(o: AdminOrderDetail): { label: string; value: string }[] {
  const x = o.totals;
  const minus = (cents: number) => `− ${euros(cents)}`;
  const rows: { label: string; value: string; show: boolean }[] = [
    { label: t.subtotal, value: euros(x.subtotalCents), show: true },
    { label: t.deliveryFee, value: euros(x.deliveryFeeCents), show: x.deliveryFeeCents > 0 },
    { label: t.serviceFee, value: euros(x.serviceFeeCents), show: x.serviceFeeCents > 0 },
    { label: t.loyaltyGift, value: minus(x.discountCents), show: x.discountCents > 0 },
    ...o.adjustments.map((a) => ({
      label: a.kind === 'fee' ? t.catalogFee(a.name) : t.catalogDiscount(a.name),
      value: a.kind === 'fee' ? euros(a.cents) : minus(a.cents),
      show: true,
    })),
    { label: t.promoCode, value: minus(x.promoDiscountCents), show: x.promoDiscountCents > 0 },
  ];
  return rows.filter((r) => r.show).map(({ label, value }) => ({ label, value }));
}
