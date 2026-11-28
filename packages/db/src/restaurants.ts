import type { Sql } from './client';

export type RestaurantStatus = 'active' | 'paused' | 'closed';

export interface Restaurant {
  readonly id: string;
  readonly tenantId: string;
  readonly name: string;
  readonly splash360Id: string;
  readonly addressLine: string;
  readonly postalCode: string;
  readonly city: string;
  readonly latitude: number | null;
  readonly longitude: number | null;
  readonly stripeAccountId: string | null;
  /** Le compte Stripe connecté peut encaisser (webhook account.updated). */
  readonly stripeChargesEnabled: boolean;
  readonly status: RestaurantStatus;
  /** Branché sur la vraie carte et la vraie caisse Splash360 (ADR 0018) ; sinon démonstration. */
  readonly splash360Live: boolean;
  /**
   * Station click and collect Splash360 (identifiant client, dernier segment du chemin des
   * webhooks, lot 23) ; null ou absent : non réglée.
   */
  readonly splash360StationId?: string | null;
}

/** Format accepté pour l'identifiant de station (contrainte de la base). */
export const SPLASH360_STATION_ID = /^[A-Za-z0-9_.-]{1,100}$/;

/** Fiche d'un restaurant créée ou modifiée au back-office (lot 27, ADR 0033). */
export interface RestaurantInput {
  readonly name: string;
  readonly addressLine: string;
  readonly postalCode: string;
  readonly city: string;
  readonly latitude: number | null;
  readonly longitude: number | null;
  readonly splash360Id: string;
  readonly status: RestaurantStatus;
}

/** Champs à modifier ; absents (ou undefined) : inchangés. */
export type RestaurantPatch = {
  readonly [K in keyof RestaurantInput]?: RestaurantInput[K] | undefined;
};

/** Toutes les méthodes exigent l'enseigne : impossible de lire le restaurant d'une autre. */
export interface RestaurantStore {
  /** Restaurants ouverts ou en pause ; `includeClosed` : aussi les restaurants fermés (back-office). */
  listByTenant(tenantId: string, options?: { includeClosed?: boolean }): Promise<Restaurant[]>;
  /**
   * Crée un restaurant et ses réglages de commande par défaut ; « conflict » si l'identifiant
   * Splash360 est déjà pris dans l'enseigne.
   */
  create(tenantId: string, input: RestaurantInput): Promise<Restaurant | 'conflict'>;
  /** Modifie les champs donnés ; « conflict » : identifiant Splash360 déjà pris dans l'enseigne. */
  update(
    tenantId: string,
    restaurantId: string,
    patch: RestaurantPatch,
  ): Promise<Restaurant | 'not_found' | 'conflict'>;
  /**
   * Supprime un restaurant sans commande. Refusé s'il en a : elles sont conservées pour la
   * comptabilité (on le ferme alors).
   */
  remove(tenantId: string, restaurantId: string): Promise<'deleted' | 'not_found' | 'has_orders'>;
  findById(tenantId: string, restaurantId: string): Promise<Restaurant | null>;
  setStripeAccount(tenantId: string, restaurantId: string, accountId: string): Promise<void>;
  /**
   * Branche ou débranche la caisse et la carte réelles Splash360 ; faux si restaurant inconnu,
   * ou si un autre restaurant est déjà branché : Splash360 donne un accès par restaurant et le
   * serveur n'en porte qu'un (ADR 0018).
   */
  setSplash360Live(tenantId: string, restaurantId: string, live: boolean): Promise<boolean>;
  /** Restaurant d'une station Splash360 (webhooks, lot 23), toutes enseignes confondues. */
  findBySplash360Station(stationId: string): Promise<Restaurant | null>;
  /** Règle la station du restaurant ; « taken » si un autre restaurant l'a déjà. */
  setSplash360Station(
    tenantId: string,
    restaurantId: string,
    stationId: string | null,
  ): Promise<'ok' | 'not_found' | 'taken'>;
}

interface Row {
  id: string;
  tenant_id: string;
  name: string;
  splash360_id: string;
  address_line: string;
  postal_code: string;
  city: string;
  latitude: number | null;
  longitude: number | null;
  stripe_account_id: string | null;
  stripe_charges_enabled: boolean;
  status: RestaurantStatus;
  splash360_live: boolean;
  splash360_station_id: string | null;
}

function toRestaurant(r: Row): Restaurant {
  return {
    id: r.id,
    tenantId: r.tenant_id,
    name: r.name,
    splash360Id: r.splash360_id,
    addressLine: r.address_line,
    postalCode: r.postal_code,
    city: r.city,
    latitude: r.latitude,
    longitude: r.longitude,
    stripeAccountId: r.stripe_account_id,
    stripeChargesEnabled: r.stripe_charges_enabled,
    status: r.status,
    splash360Live: r.splash360_live,
    splash360StationId: r.splash360_station_id,
  };
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const isUniqueViolation = (error: unknown) => (error as { code?: string }).code === '23505';

export function createPostgresRestaurantStore(sql: Sql): RestaurantStore {
  return {
    async listByTenant(tenantId, options) {
      const rows = await sql<Row[]>`
        select * from public.restaurants
        where tenant_id = ${tenantId} ${options?.includeClosed ? sql`` : sql`and status <> 'closed'`}
        order by name`;
      return rows.map(toRestaurant);
    },
    async create(tenantId, i) {
      try {
        return await sql.begin(async (tx) => {
          const [row] = await tx<Row[]>`
            insert into public.restaurants (tenant_id, name, splash360_id, address_line, postal_code, city,
              latitude, longitude, status)
            values (${tenantId}, ${i.name}, ${i.splash360Id}, ${i.addressLine}, ${i.postalCode}, ${i.city},
              ${i.latitude}, ${i.longitude}, ${i.status})
            returning *`;
          if (!row) throw new Error('Création impossible');
          // Réglages par défaut (retrait seul, 20 min) : la page Réglages s'ouvre aussitôt.
          await tx`insert into public.restaurant_settings (restaurant_id, tenant_id)
                   values (${row.id}, ${tenantId})`;
          return toRestaurant(row);
        });
      } catch (error) {
        if (isUniqueViolation(error)) return 'conflict';
        throw error;
      }
    },
    async update(tenantId, restaurantId, p) {
      if (!UUID.test(restaurantId)) return 'not_found';
      const has = (k: keyof RestaurantInput) => p[k] !== undefined;
      try {
        const [row] = await sql<Row[]>`
          update public.restaurants set
            name = ${has('name') ? sql`${p.name ?? null}` : sql`name`},
            address_line = ${has('addressLine') ? sql`${p.addressLine ?? null}` : sql`address_line`},
            postal_code = ${has('postalCode') ? sql`${p.postalCode ?? null}` : sql`postal_code`},
            city = ${has('city') ? sql`${p.city ?? null}` : sql`city`},
            latitude = ${has('latitude') ? sql`${p.latitude ?? null}::double precision` : sql`latitude`},
            longitude = ${has('longitude') ? sql`${p.longitude ?? null}::double precision` : sql`longitude`},
            splash360_id = ${has('splash360Id') ? sql`${p.splash360Id ?? null}` : sql`splash360_id`},
            status = ${has('status') ? sql`${p.status ?? null}` : sql`status`}
          where tenant_id = ${tenantId} and id = ${restaurantId}
          returning *`;
        return row ? toRestaurant(row) : 'not_found';
      } catch (error) {
        if (isUniqueViolation(error)) return 'conflict';
        throw error;
      }
    },
    async remove(tenantId, restaurantId) {
      if (!UUID.test(restaurantId)) return 'not_found';
      return sql.begin(async (tx) => {
        const [r] = await tx<{ id: string; has_orders: boolean }[]>`
          select id, exists (select 1 from public.orders o where o.restaurant_id = r.id) as has_orders
          from public.restaurants r where tenant_id = ${tenantId} and id = ${restaurantId} for update`;
        if (!r) return 'not_found' as const;
        if (r.has_orders) return 'has_orders' as const;
        // Les comptes d'équipe rattachés à ce restaurant disparaissent avec lui (cascade).
        await tx`delete from public.restaurants where tenant_id = ${tenantId} and id = ${restaurantId}`;
        return 'deleted' as const;
      });
    },
    async findById(tenantId, restaurantId) {
      if (!UUID.test(restaurantId)) return null;
      const rows = await sql<Row[]>`
        select * from public.restaurants
        where tenant_id = ${tenantId} and id = ${restaurantId}
        limit 1`;
      return rows[0] ? toRestaurant(rows[0]) : null;
    },
    async setStripeAccount(tenantId, restaurantId, accountId) {
      await sql`update public.restaurants set stripe_account_id = ${accountId}
                where tenant_id = ${tenantId} and id = ${restaurantId} and stripe_account_id is null`;
    },
    async setSplash360Live(tenantId, restaurantId, live) {
      if (!UUID.test(restaurantId)) return false;
      const rows = await sql`update public.restaurants set splash360_live = ${live}
                where tenant_id = ${tenantId} and id = ${restaurantId}
                  and (not ${live} or not exists (
                    select 1 from public.restaurants o
                    where o.splash360_live and o.id <> ${restaurantId}))
                returning id`;
      return rows.length > 0;
    },
    async findBySplash360Station(stationId) {
      if (!SPLASH360_STATION_ID.test(stationId)) return null;
      const rows = await sql<Row[]>`
        select * from public.restaurants where splash360_station_id = ${stationId} limit 1`;
      return rows[0] ? toRestaurant(rows[0]) : null;
    },
    async setSplash360Station(tenantId, restaurantId, stationId) {
      if (!UUID.test(restaurantId)) return 'not_found';
      if (stationId !== null && !SPLASH360_STATION_ID.test(stationId)) return 'not_found';
      try {
        const rows = await sql`update public.restaurants set splash360_station_id = ${stationId}
                  where tenant_id = ${tenantId} and id = ${restaurantId} returning id`;
        return rows.length > 0 ? 'ok' : 'not_found';
      } catch (error) {
        // Index unique : la station est déjà rattachée à un autre restaurant.
        if ((error as { code?: string }).code === '23505') return 'taken';
        throw error;
      }
    },
  };
}

export function createMemoryRestaurantStore(
  source: readonly Restaurant[],
  /** Restaurants qui ont des commandes (suppression refusée). */
  hasOrders: (restaurantId: string) => boolean = () => false,
): RestaurantStore {
  // Copie : les tests ne partagent pas d'état entre eux.
  const restaurants = source.map((r) => ({ ...r }));
  const taken = (tenantId: string, splash360Id: string, except: string | null) =>
    restaurants.some(
      (r) => r.tenantId === tenantId && r.splash360Id === splash360Id && r.id !== except,
    );
  return {
    listByTenant: (tenantId, options) =>
      Promise.resolve(
        restaurants
          .filter(
            (r) => r.tenantId === tenantId && (options?.includeClosed || r.status !== 'closed'),
          )
          .sort((a, b) => a.name.localeCompare(b.name)),
      ),
    create(tenantId, i) {
      if (taken(tenantId, i.splash360Id, null)) return Promise.resolve('conflict' as const);
      const r: Restaurant = {
        id: crypto.randomUUID(),
        tenantId,
        ...i,
        stripeAccountId: null,
        stripeChargesEnabled: false,
        splash360Live: false,
        splash360StationId: null,
      };
      restaurants.push(r);
      return Promise.resolve({ ...r });
    },
    update(tenantId, restaurantId, p) {
      const r = restaurants.find((x) => x.tenantId === tenantId && x.id === restaurantId);
      if (!r) return Promise.resolve('not_found' as const);
      if (p.splash360Id !== undefined && taken(tenantId, p.splash360Id, restaurantId))
        return Promise.resolve('conflict' as const);
      const defined = Object.fromEntries(Object.entries(p).filter(([, v]) => v !== undefined));
      Object.assign(r, defined);
      return Promise.resolve({ ...r });
    },
    remove(tenantId, restaurantId) {
      const i = restaurants.findIndex((x) => x.tenantId === tenantId && x.id === restaurantId);
      if (i < 0) return Promise.resolve('not_found' as const);
      if (hasOrders(restaurantId)) return Promise.resolve('has_orders' as const);
      restaurants.splice(i, 1);
      return Promise.resolve('deleted' as const);
    },
    findById(tenantId, restaurantId) {
      const r = restaurants.find((x) => x.tenantId === tenantId && x.id === restaurantId);
      return Promise.resolve(r ? { ...r } : null);
    },
    setStripeAccount(tenantId, restaurantId, accountId) {
      const r = restaurants.find((x) => x.tenantId === tenantId && x.id === restaurantId);
      if (r && !r.stripeAccountId) Object.assign(r, { stripeAccountId: accountId });
      return Promise.resolve();
    },
    setSplash360Live(tenantId, restaurantId, live) {
      const r = restaurants.find((x) => x.tenantId === tenantId && x.id === restaurantId);
      const other = restaurants.some((x) => x.splash360Live && x.id !== restaurantId);
      if (!r || (live && other)) return Promise.resolve(false);
      Object.assign(r, { splash360Live: live });
      return Promise.resolve(true);
    },
    findBySplash360Station(stationId) {
      return Promise.resolve(restaurants.find((r) => r.splash360StationId === stationId) ?? null);
    },
    setSplash360Station(tenantId, restaurantId, stationId) {
      const r = restaurants.find((x) => x.tenantId === tenantId && x.id === restaurantId);
      if (!r) return Promise.resolve('not_found' as const);
      if (
        stationId !== null &&
        restaurants.some((x) => x.id !== restaurantId && x.splash360StationId === stationId)
      )
        return Promise.resolve('taken' as const);
      Object.assign(r, { splash360StationId: stationId });
      return Promise.resolve('ok' as const);
    },
  };
}
