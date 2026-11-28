'use client';

import { adminMenuSchema, type AdminRestaurant } from '@splash360/contracts';
import { can } from '@splash360/core';
import { messages } from '@splash360/i18n';
import { useCallback, useState } from 'react';
import { z } from 'zod';
import { RestaurantPicker } from '@/components/RestaurantPicker';
import { api, euros } from '@/lib/api';
import { moveItem, orderOverrides } from '@/lib/menu-order';
import { useSession } from '@/lib/session';
import { useApi } from '@/lib/use-api';
import { LoadError } from '@/components/LoadError';

const t = messages.admin.menu;

/**
 * Carte en lecture seule : aperçu, actualisation, masquage (`menu.pause`) ; ordre des catégories et
 * des produits, mise en avant sur l'accueil (`menu.manage`, lot 27).
 */
export default function MenuPage() {
  const { auth, me } = useSession();
  const manage = can(me.role, 'menu.manage');
  const [error, setError] = useState<string | null>(null);
  const [restaurant, setRestaurant] = useState<AdminRestaurant | null>(null);
  const pick = useCallback((r: AdminRestaurant) => setRestaurant(r), []);
  const menu = useApi(restaurant ? `/restaurants/${restaurant.id}/menu` : null, adminMenuSchema);
  const m = menu.data;
  const isHidden = (kind: 'category' | 'product', id: string) =>
    m?.overrides.some((o) => o.kind === kind && o.itemId === id && o.hidden) ?? false;

  const isFeatured = (id: string) =>
    m?.overrides.some((o) => o.kind === 'product' && o.itemId === id && o.featured === true) ??
    false;

  const send = async (overrides: unknown[]) => {
    if (!restaurant) return;
    try {
      await api(auth, `/restaurants/${restaurant.id}/menu/overrides`, z.undefined(), {
        method: 'PUT',
        body: { overrides },
      });
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : messages.admin.common.error);
    }
    await menu.reload();
  };

  // Rang et masquage absents : gardés par le serveur (lot 27, un masquage n'efface plus l'ordre).
  const toggleFeatured = (id: string) =>
    send([
      {
        kind: 'product',
        itemId: id,
        hidden: isHidden('product', id),
        featured: !isFeatured(id),
      },
    ]);

  const toggle = (kind: 'category' | 'product', id: string) =>
    send([{ kind, itemId: id, hidden: !isHidden(kind, id) }]);

  /** Monte ou descend un élément dans son groupe ; tout le groupe reçoit un rang. */
  const move = (
    kind: 'category' | 'product',
    ids: readonly string[],
    id: string,
    delta: -1 | 1,
  ) => {
    const next = moveItem(ids, id, delta);
    if (next) void send(orderOverrides(kind, next, m?.overrides ?? []));
  };

  const categoryIds = m?.categories.map((c) => c.id) ?? [];

  const refresh = async () => {
    if (!restaurant) return;
    await api(auth, `/restaurants/${restaurant.id}/menu/refresh`, z.undefined(), {
      method: 'POST',
    });
    await menu.reload();
  };

  return (
    <div className="stack">
      <LoadError error={menu.error} onRetry={() => void menu.reload()} />
      <header className="row between">
        <h1>{messages.admin.nav.menu}</h1>
        <div className="row">
          <RestaurantPicker value={restaurant?.id ?? null} onChange={pick} />
          {can(me.role, 'menu.manage') ? (
            <button type="button" onClick={() => void refresh()}>
              {t.refresh}
            </button>
          ) : null}
        </div>
      </header>
      <p className="muted">{t.readOnly}</p>
      {manage ? <p className="muted">{t.featuredHint}</p> : null}
      {error ? (
        <p className="error" role="alert">
          {error}
        </p>
      ) : null}
      {m?.stale ? <p className="banner warning">{t.stale}</p> : null}
      {m && m.warnings.length > 0 ? (
        <p className="banner warning">
          {t.warnings(new Set(m.warnings.map((w) => w.productId)).size)}
        </p>
      ) : null}
      {m?.categories.map((cat) => (
        <section
          key={cat.id}
          className={`card stack ${isHidden('category', cat.id) ? 'muted' : ''}`}
          style={{ gap: 8 }}
        >
          <header className="row between">
            <h2 style={{ margin: 0 }}>{cat.name}</h2>
            <span className="row" style={{ gap: 8 }}>
              {manage ? (
                <MoveButtons
                  name={cat.name}
                  first={categoryIds[0] === cat.id}
                  last={categoryIds.at(-1) === cat.id}
                  onMove={(d) => move('category', categoryIds, cat.id, d)}
                />
              ) : null}
              <button
                type="button"
                className="link"
                onClick={() => void toggle('category', cat.id)}
              >
                {isHidden('category', cat.id) ? t.show : t.hide}
              </button>
            </span>
          </header>
          <table>
            <tbody>
              {cat.products.map((p, index) => (
                <tr
                  key={p.id}
                  data-testid={`product-${p.id}`}
                  className={isHidden('product', p.id) || !p.available ? 'muted' : ''}
                >
                  <td style={{ width: 64 }}>
                    {p.imageUrl ? (
                      <img
                        src={p.imageUrl}
                        alt=""
                        width={48}
                        height={48}
                        style={{ objectFit: 'contain', borderRadius: 10, background: '#fff' }}
                      />
                    ) : null}
                  </td>
                  <td>
                    <strong>{p.name}</strong>
                    {isHidden('product', p.id) ? (
                      <span className="badge warn">{t.paused}</span>
                    ) : null}
                    {!p.available ? (
                      <span className="badge">{messages.menu.unavailable}</span>
                    ) : null}
                    {isFeatured(p.id) ? <span className="badge ok">★ {t.featured}</span> : null}
                  </td>
                  <td className="num">{euros(p.priceCents)}</td>
                  <td className="num" style={{ whiteSpace: 'nowrap' }}>
                    {manage ? (
                      <MoveButtons
                        name={p.name}
                        first={index === 0}
                        last={index === cat.products.length - 1}
                        onMove={(d) =>
                          move(
                            'product',
                            cat.products.map((x) => x.id),
                            p.id,
                            d,
                          )
                        }
                      />
                    ) : null}
                    {manage ? (
                      <button
                        type="button"
                        aria-pressed={isFeatured(p.id)}
                        aria-label={
                          isFeatured(p.id) ? t.unfeatureLabel(p.name) : t.featureLabel(p.name)
                        }
                        onClick={() => void toggleFeatured(p.id)}
                        style={{ marginRight: 8 }}
                      >
                        {isFeatured(p.id) ? t.unfeature : t.feature}
                      </button>
                    ) : null}
                    <button
                      type="button"
                      aria-label={`${isHidden('product', p.id) ? t.resume : t.pause} : ${p.name}`}
                      onClick={() => void toggle('product', p.id)}
                    >
                      {isHidden('product', p.id) ? t.resume : t.pause}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      ))}
    </div>
  );
}

/** Boutons « monter » et « descendre » d'une catégorie ou d'un produit (lot 27). */
function MoveButtons({
  name,
  first,
  last,
  onMove,
}: {
  name: string;
  first: boolean;
  last: boolean;
  onMove: (delta: -1 | 1) => void;
}) {
  return (
    <span className="row" style={{ gap: 4, display: 'inline-flex', marginRight: 8 }}>
      <button
        type="button"
        disabled={first}
        aria-label={t.moveUp(name)}
        title={t.moveUp(name)}
        onClick={() => onMove(-1)}
      >
        ↑
      </button>
      <button
        type="button"
        disabled={last}
        aria-label={t.moveDown(name)}
        title={t.moveDown(name)}
        onClick={() => onMove(1)}
      >
        ↓
      </button>
    </span>
  );
}
