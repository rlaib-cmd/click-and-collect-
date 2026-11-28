'use client';

import {
  adminRestaurantSchema,
  geocodeResultsSchema,
  restaurantCreateSchema,
  restaurantUpdateSchema,
  type AdminRestaurant,
  type GeocodeResults,
} from '@splash360/contracts';
import { can, canEditRestaurantField } from '@splash360/core';
import { messages } from '@splash360/i18n';
import { useState, type FormEvent } from 'react';
import { z } from 'zod';
import { LoadError } from '@/components/LoadError';
import { restaurantsSchema } from '@/components/RestaurantPicker';
import { api } from '@/lib/api';
import {
  EMPTY_RESTAURANT_FORM,
  formFromRestaurant,
  geocodeQuery,
  mapLink,
  parseCoordinate,
  restaurantPayload,
  type RestaurantForm,
} from '@/lib/restaurant-form';
import { useSession } from '@/lib/session';
import { useApi } from '@/lib/use-api';

const t = messages.admin.restaurants;

const PILL: Record<AdminRestaurant['status'], string> = {
  active: 'pill success',
  paused: 'pill warning',
  closed: 'pill danger',
};

type Editing = { kind: 'create' } | { kind: 'edit'; restaurant: AdminRestaurant };

/** Fiches des restaurants (lot 27, ADR 0033) : liste, création, modification, position GPS. */
export default function RestaurantsPage() {
  const { auth, me } = useSession();
  const platform = can(me.role, 'platform');
  const list = useApi('/restaurants?all=1', restaurantsSchema);
  const [editing, setEditing] = useState<Editing | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const fail = (err: unknown) =>
    setError(err instanceof Error ? err.message : messages.admin.common.error);

  const patch = async (r: AdminRestaurant, body: Record<string, unknown>) => {
    try {
      await api(auth, `/restaurants/${r.id}`, adminRestaurantSchema, { method: 'PATCH', body });
      setError(null);
      await list.reload();
    } catch (err) {
      fail(err);
    }
  };

  const toggleClosed = async (r: AdminRestaurant) => {
    const closing = r.status !== 'closed';
    if (!window.confirm(closing ? t.confirmClose(r.name) : t.confirmReopen(r.name))) return;
    await patch(r, { status: closing ? 'closed' : 'active' });
  };

  const remove = async (r: AdminRestaurant) => {
    if (!window.confirm(t.confirmDelete(r.name))) return;
    try {
      await api(auth, `/restaurants/${r.id}`, z.undefined(), { method: 'DELETE' });
      setError(null);
      await list.reload();
    } catch (err) {
      fail(err);
    }
  };

  const restaurants = list.data?.restaurants ?? [];

  return (
    <div className="stack">
      <LoadError error={list.error} onRetry={() => void list.reload()} />
      <header className="page-head">
        <div>
          <h1>{messages.admin.nav.restaurants}</h1>
          <p>{t.intro}</p>
        </div>
        {platform ? (
          <button
            type="button"
            className="primary"
            onClick={() => {
              setNotice(null);
              setEditing({ kind: 'create' });
            }}
          >
            {t.create}
          </button>
        ) : null}
      </header>
      {!platform ? <p className="muted">{t.platformOnly}</p> : null}
      {error ? (
        <p className="banner danger" role="alert">
          {error}
        </p>
      ) : null}
      {notice ? (
        <p className="banner info" role="status">
          {notice}
        </p>
      ) : null}

      {editing ? (
        <RestaurantEditor
          key={editing.kind === 'edit' ? editing.restaurant.id : 'new'}
          editing={editing}
          onDone={async (message) => {
            setEditing(null);
            setNotice(message);
            await list.reload();
          }}
          onCancel={() => setEditing(null)}
        />
      ) : null}

      <div className="table-box">
        <table>
          <thead>
            <tr>
              <th scope="col">{t.name}</th>
              <th scope="col">{t.addressLine}</th>
              <th scope="col">{t.position}</th>
              <th scope="col">{t.status}</th>
              <th scope="col" className="num">
                {messages.admin.console.columns.actions}
              </th>
            </tr>
          </thead>
          <tbody>
            {list.data && restaurants.length === 0 ? (
              <tr>
                <td colSpan={5} className="muted">
                  {t.empty}
                </td>
              </tr>
            ) : null}
            {restaurants.map((r) => {
              const link = mapLink(r.latitude, r.longitude);
              return (
                <tr key={r.id} data-testid={`restaurant-${r.id}`}>
                  <td>
                    <strong>{r.name}</strong>
                    <div className="muted" style={{ fontSize: 12 }}>
                      {t.splash360Id} : {r.splash360Id}
                    </div>
                  </td>
                  <td>
                    {r.addressLine}
                    <div className="muted">
                      {r.postalCode} {r.city}
                    </div>
                  </td>
                  <td>
                    {link ? (
                      <a href={link} target="_blank" rel="noreferrer">
                        {r.latitude}, {r.longitude}
                      </a>
                    ) : (
                      <span className="pill warning" title={t.noPositionHint}>
                        {t.noPosition}
                      </span>
                    )}
                  </td>
                  <td>
                    <span className={PILL[r.status]}>
                      <span className="dot" />
                      {t.statuses[r.status]}
                    </span>
                  </td>
                  <td className="num">
                    <span className="row" style={{ justifyContent: 'flex-end', gap: 8 }}>
                      <button
                        type="button"
                        onClick={() => {
                          setNotice(null);
                          setEditing({ kind: 'edit', restaurant: r });
                        }}
                      >
                        {t.edit}
                      </button>
                      {platform ? (
                        <>
                          <button type="button" onClick={() => void toggleClosed(r)}>
                            {r.status === 'closed' ? t.reopen : t.close}
                          </button>
                          <button
                            type="button"
                            className="link danger"
                            onClick={() => void remove(r)}
                          >
                            {t.delete}
                          </button>
                        </>
                      ) : null}
                    </span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function RestaurantEditor({
  editing,
  onDone,
  onCancel,
}: {
  editing: Editing;
  onDone: (message: string) => Promise<void>;
  onCancel: () => void;
}) {
  const { auth, me } = useSession();
  const creating = editing.kind === 'create';
  const [form, setForm] = useState<RestaurantForm>(
    creating ? EMPTY_RESTAURANT_FORM : formFromRestaurant(editing.restaurant),
  );
  const [error, setError] = useState<string | null>(null);
  const [geo, setGeo] = useState<{
    busy: boolean;
    message: string | null;
    choices: GeocodeResults['results'];
  }>({ busy: false, message: null, choices: [] });
  const editSplash360Id = canEditRestaurantField(me.role, 'splash360Id');

  const set = (k: keyof RestaurantForm, v: string) => setForm((f) => ({ ...f, [k]: v }));

  const applyResult = (r: GeocodeResults['results'][number]) =>
    setForm((f) => ({
      ...f,
      latitude: r.latitude === null ? f.latitude : String(r.latitude),
      longitude: r.longitude === null ? f.longitude : String(r.longitude),
      postalCode: f.postalCode || r.postalCode,
      city: f.city || r.city,
    }));

  const locate = async () => {
    setGeo({ busy: true, message: null, choices: [] });
    try {
      const q = encodeURIComponent(geocodeQuery(form));
      const { results } = await api(auth, `/geocode?q=${q}`, geocodeResultsSchema);
      const usable = results.filter((r) => r.latitude !== null && r.longitude !== null);
      const first = usable[0];
      if (!first) return setGeo({ busy: false, message: t.geocodeNone, choices: [] });
      applyResult(first);
      setGeo({
        busy: false,
        message: usable.length > 1 ? t.geocodePick : t.positionHint,
        choices: usable.length > 1 ? usable : [],
      });
    } catch {
      setGeo({ busy: false, message: t.geocodeFailed, choices: [] });
    }
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const payload = restaurantPayload(form, editSplash360Id);
    const parsed = creating
      ? restaurantCreateSchema.safeParse(payload)
      : restaurantUpdateSchema.safeParse(payload);
    if (!parsed.success) return setError(t.invalid);
    try {
      if (creating) {
        await api(auth, '/restaurants', adminRestaurantSchema, {
          method: 'POST',
          body: parsed.data,
        });
        await onDone(t.created(payload.name));
      } else {
        await api(auth, `/restaurants/${editing.restaurant.id}`, adminRestaurantSchema, {
          method: 'PATCH',
          body: parsed.data,
        });
        await onDone(t.saved);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : messages.admin.common.error);
    }
  };

  const link = mapLink(parseCoordinate(form.latitude), parseCoordinate(form.longitude));
  const fields = ['name', 'addressLine', 'postalCode', 'city'] as const;

  return (
    <form
      className="card stack"
      onSubmit={(e) => void submit(e)}
      aria-label={creating ? t.createTitle : t.editTitle(editing.restaurant.name)}
    >
      <h2 style={{ margin: 0 }}>
        {creating ? t.createTitle : t.editTitle(editing.restaurant.name)}
      </h2>
      <div className="grid">
        {fields.map((k) => (
          <label key={k}>
            {t[k]}
            <input
              required
              value={form[k]}
              inputMode={k === 'postalCode' ? 'numeric' : undefined}
              maxLength={k === 'postalCode' ? 5 : 200}
              onChange={(e) => set(k, e.target.value)}
            />
          </label>
        ))}
        <label>
          {t.splash360Id}
          <input
            required={creating}
            disabled={!editSplash360Id}
            title={t.splash360IdHint}
            value={form.splash360Id}
            onChange={(e) => set('splash360Id', e.target.value)}
          />
        </label>
      </div>
      <fieldset className="stack">
        <legend>{t.position}</legend>
        <div className="row wrap">
          <button
            type="button"
            disabled={geo.busy || geocodeQuery(form).length < 3}
            onClick={() => void locate()}
          >
            {geo.busy ? t.geocoding : t.geocode}
          </button>
          <label className="inline">
            {t.latitude}
            <input
              inputMode="decimal"
              value={form.latitude}
              onChange={(e) => set('latitude', e.target.value)}
            />
          </label>
          <label className="inline">
            {t.longitude}
            <input
              inputMode="decimal"
              value={form.longitude}
              onChange={(e) => set('longitude', e.target.value)}
            />
          </label>
          {link ? (
            <a href={link} target="_blank" rel="noreferrer">
              {t.checkOnMap}
            </a>
          ) : null}
        </div>
        {geo.message ? (
          <p className="muted" role="status" style={{ margin: 0 }}>
            {geo.message}
          </p>
        ) : null}
        {geo.choices.length > 0 ? (
          <ul className="stack" style={{ margin: 0, paddingLeft: 18 }}>
            {geo.choices.map((r) => (
              <li key={r.label}>
                <button type="button" className="link" onClick={() => applyResult(r)}>
                  {r.label}
                </button>
              </li>
            ))}
          </ul>
        ) : null}
      </fieldset>
      {error ? (
        <p className="error" role="alert">
          {error}
        </p>
      ) : null}
      <div className="row">
        <button type="submit" className="primary">
          {creating ? t.create : messages.admin.common.save}
        </button>
        <button type="button" className="ghost" onClick={onCancel}>
          {messages.admin.common.cancel}
        </button>
      </div>
    </form>
  );
}
