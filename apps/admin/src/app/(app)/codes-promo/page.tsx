'use client';

import {
  adminPromosSchema,
  promoInputSchema,
  promoUpdateSchema,
  type AdminPromoDto,
} from '@splash360/contracts';
import { canDeletePromo } from '@splash360/core';
import { messages } from '@splash360/i18n';
import { useState, type FormEvent } from 'react';
import { z } from 'zod';
import { api, ApiError } from '@/lib/api';
import { useSession } from '@/lib/session';
import { useApi } from '@/lib/use-api';
import { LoadError } from '@/components/LoadError';

const t = messages.admin.promos;
const createdSchema = z.object({ id: z.uuid() });

const euros = (cents: number) => (cents / 100).toFixed(2).replace('.', ',') + ' €';
const toCents = (v: string) => Math.round(Number(v.replace(',', '.')) * 100);
const describe = (p: AdminPromoDto) =>
  p.kind === 'percent' ? `−${p.value} %` : `−${euros(p.value)}`;
const day = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString('fr-FR') : '—');
/** Date ISO → « AAAA-MM-JJ » du champ date (heure locale du navigateur). */
const dateInput = (iso: string | null) => {
  if (!iso) return '';
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

const EMPTY = {
  code: '',
  kind: 'percent' as 'percent' | 'fixed',
  value: '',
  minSubtotal: '',
  startsAt: '',
  endsAt: '',
  maxUses: '',
};

/**
 * Codes promo de l'enseigne (lot 11, ADR 0015) : création, modification et suppression (lot 27 :
 * remise figée une fois le code utilisé, suppression d'un code jamais utilisé), désactivation.
 */
export default function PromosPage() {
  const { auth } = useSession();
  const { data, error: loadError, reload } = useApi('/promos', adminPromosSchema);
  const [form, setForm] = useState(EMPTY);
  const [editing, setEditing] = useState<AdminPromoDto | null>(null);
  const [error, setError] = useState<string | null>(null);
  const locked = editing !== null && editing.uses > 0;

  const fields = () => ({
    kind: form.kind,
    value: form.kind === 'percent' ? Number(form.value) : toCents(form.value),
    minSubtotalCents: form.minSubtotal ? toCents(form.minSubtotal) : 0,
    startsAt: form.startsAt ? new Date(`${form.startsAt}T00:00:00`).toISOString() : null,
    endsAt: form.endsAt ? new Date(`${form.endsAt}T23:59:59`).toISOString() : null,
    maxUses: form.maxUses ? Number(form.maxUses) : null,
  });

  const done = async () => {
    setForm(EMPTY);
    setEditing(null);
    setError(null);
    await reload();
  };

  const save = async (e: FormEvent) => {
    e.preventDefault();
    try {
      if (editing) {
        const body = promoUpdateSchema.safeParse(fields());
        if (!body.success) return setError(messages.admin.common.error);
        await api(auth, `/promos/${editing.id}`, z.undefined(), { method: 'PUT', body: body.data });
      } else {
        const body = promoInputSchema.safeParse({ code: form.code, ...fields() });
        if (!body.success) return setError(messages.admin.common.error);
        await api(auth, '/promos', createdSchema, { method: 'POST', body: body.data });
      }
      await done();
    } catch (err) {
      setError(err instanceof Error ? err.message : messages.admin.common.error);
    }
  };

  const edit = (p: AdminPromoDto) => {
    setEditing(p);
    setError(null);
    setForm({
      code: p.code,
      kind: p.kind,
      value: p.kind === 'percent' ? String(p.value) : (p.value / 100).toFixed(2).replace('.', ','),
      minSubtotal:
        p.minSubtotalCents > 0 ? (p.minSubtotalCents / 100).toFixed(2).replace('.', ',') : '',
      startsAt: dateInput(p.startsAt),
      endsAt: dateInput(p.endsAt),
      maxUses: p.maxUses === null ? '' : String(p.maxUses),
    });
  };

  const remove = async (p: AdminPromoDto) => {
    if (!window.confirm(t.confirmDelete(p.code))) return;
    try {
      await api(auth, `/promos/${p.id}`, z.undefined(), { method: 'DELETE' });
      if (editing?.id === p.id) setEditing(null);
      setError(null);
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : messages.admin.common.error);
    }
  };

  const toggle = async (p: AdminPromoDto) => {
    await api(auth, `/promos/${p.id}`, z.undefined(), {
      method: 'PATCH',
      body: { active: !p.active },
    });
    await reload();
  };

  if (loadError instanceof ApiError && loadError.status === 404) {
    return (
      <div className="stack">
        <h1>{messages.admin.nav.promos}</h1>
        <p className="muted">{messages.admin.common.error}</p>
      </div>
    );
  }

  return (
    <div className="stack">
      <LoadError
        error={loadError instanceof ApiError && loadError.status === 404 ? null : loadError}
        onRetry={() => void reload()}
      />
      <h1>{messages.admin.nav.promos}</h1>
      <p className="muted">{t.hint}</p>
      <table>
        <thead>
          <tr>
            <th>{t.code}</th>
            <th>{t.kind}</th>
            <th className="num">{t.minSubtotal}</th>
            <th>{t.startsAt}</th>
            <th>{t.endsAt}</th>
            <th className="num">{t.uses}</th>
            <th>{t.status}</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {data?.promos.length === 0 ? (
            <tr>
              <td colSpan={8} className="muted">
                {t.empty}
              </td>
            </tr>
          ) : null}
          {data?.promos.map((p) => (
            <tr key={p.id} className={p.active ? '' : 'muted'}>
              <td>
                <strong>{p.code}</strong>
              </td>
              <td>{describe(p)}</td>
              <td className="num">{p.minSubtotalCents > 0 ? euros(p.minSubtotalCents) : '—'}</td>
              <td>{day(p.startsAt)}</td>
              <td>{day(p.endsAt)}</td>
              <td className="num">
                {p.uses} / {p.maxUses ?? t.unlimited}
              </td>
              <td>{p.active ? t.active : t.inactive}</td>
              <td style={{ whiteSpace: 'nowrap' }}>
                <button type="button" className="link" onClick={() => edit(p)}>
                  {t.edit}
                </button>{' '}
                <button type="button" className="link" onClick={() => void toggle(p)}>
                  {p.active ? t.deactivate : t.activate}
                </button>{' '}
                {canDeletePromo(p.uses) ? (
                  <button type="button" className="link danger" onClick={() => void remove(p)}>
                    {t.delete}
                  </button>
                ) : null}
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      <form className="card stack" onSubmit={(e) => void save(e)}>
        <h2>{editing ? t.editTitle(editing.code) : t.create}</h2>
        {locked ? <p className="muted">{t.lockedHint}</p> : null}
        <div className="row wrap">
          <input
            required
            disabled={editing !== null}
            aria-label={t.code}
            placeholder={t.code}
            value={form.code}
            onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })}
          />
          <select
            aria-label={t.kind}
            disabled={locked}
            value={form.kind}
            onChange={(e) => setForm({ ...form, kind: e.target.value as 'percent' | 'fixed' })}
          >
            <option value="percent">{t.percent}</option>
            <option value="fixed">{t.fixed}</option>
          </select>
          <input
            required
            disabled={locked}
            inputMode="decimal"
            aria-label={form.kind === 'percent' ? t.valuePercent : t.valueEuros}
            placeholder={form.kind === 'percent' ? t.valuePercent : t.valueEuros}
            value={form.value}
            onChange={(e) => setForm({ ...form, value: e.target.value })}
          />
          <input
            inputMode="decimal"
            aria-label={t.minSubtotal}
            placeholder={t.minSubtotal}
            value={form.minSubtotal}
            onChange={(e) => setForm({ ...form, minSubtotal: e.target.value })}
          />
          <label className="row">
            {t.startsAt}
            <input
              type="date"
              aria-label={t.startsAt}
              value={form.startsAt}
              onChange={(e) => setForm({ ...form, startsAt: e.target.value })}
            />
          </label>
          <label className="row">
            {t.endsAt}
            <input
              type="date"
              aria-label={t.endsAt}
              value={form.endsAt}
              onChange={(e) => setForm({ ...form, endsAt: e.target.value })}
            />
          </label>
          <input
            inputMode="numeric"
            aria-label={t.maxUses}
            placeholder={`${t.maxUses} (${t.unlimited.toLowerCase()})`}
            value={form.maxUses}
            onChange={(e) => setForm({ ...form, maxUses: e.target.value })}
          />
          <button type="submit" className="primary">
            {editing ? messages.admin.common.save : t.create}
          </button>
          {editing ? (
            <button
              type="button"
              className="ghost"
              onClick={() => {
                setEditing(null);
                setForm(EMPTY);
              }}
            >
              {messages.admin.common.cancel}
            </button>
          ) : null}
        </div>
        {error ? (
          <p className="error" role="alert">
            {error}
          </p>
        ) : null}
      </form>
    </div>
  );
}
