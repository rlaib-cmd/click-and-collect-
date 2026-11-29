import { MenuUnavailableError, type MenuCache } from '@splash360/api-menu';
import {
  menuModeSchema,
  subdomainSchema,
  tenantThemeSchema,
  type PublicLegal,
  type RestaurantDto,
  type TenantConfig,
} from '@splash360/contracts';
import type {
  AdminStore,
  Restaurant,
  RestaurantStore,
  TenantStore,
  TenantWithTheme,
} from '@splash360/db';
import {
  DEFAULT_DOCUMENT_VERSIONS,
  menuForMode,
  promotedProducts,
  type LegalDocumentKind,
} from '@splash360/core';
import { DEFAULT_THEME } from '@splash360/theme';
import { Hono } from 'hono';
import { isValidPreviewToken } from '../admin/theme-preview';
import { apiError } from '../errors';
import { toMenuDto } from '../menu-dto';
import type { MenuPhotos } from '../menu-photos/mirror';
import { registerAmbassadorRoutes, type AmbassadorRoutesDeps } from './ambassador';
import { registerCardRoutes, type CardRoutesDeps } from './cards';
import { registerLoyaltyRoutes, type LoyaltyRoutesDeps } from './loyalty';
import { registerOrderingRoutes, type OrderingRoutesDeps } from './ordering';
import { registerPaymentRoutes, type PaymentRoutesDeps } from './payments';
import { registerProximityRoutes, type ProximityRoutesDeps } from './proximity';

export interface TenantRoutesDeps
  extends
    OrderingRoutesDeps,
    PaymentRoutesDeps,
    LoyaltyRoutesDeps,
    AmbassadorRoutesDeps,
    CardRoutesDeps,
    ProximityRoutesDeps {
  readonly admin: AdminStore;
  readonly tenants: TenantStore;
  readonly restaurants: RestaurantStore;
  readonly menus: MenuCache;
  /** Secret des liens d'aperçu du brouillon de design (lot 12). */
  readonly previewSecret?: string;
  /** Photos allégées (ADR 0034) ; absent : adresses d'origine. */
  readonly menuPhotos?: MenuPhotos | null | undefined;
}

type Env = { Variables: { tenant: TenantWithTheme } };

function toRestaurantDto(r: Restaurant): RestaurantDto {
  return {
    id: r.id,
    name: r.name,
    addressLine: r.addressLine,
    postalCode: r.postalCode,
    city: r.city,
    status: r.status === 'paused' ? 'paused' : 'active',
    latitude: r.latitude,
    longitude: r.longitude,
  };
}

/**
 * Routes publiques de l'application client, toutes rattachées à une enseigne active
 * (ADR 0002 et 0004). Un restaurant n'est jamais lu en dehors de son enseigne.
 */
export function tenantRoutes(deps: TenantRoutesDeps) {
  const app = new Hono<Env>();

  const previewDraft = async (tenantId: string, token: string | undefined) => {
    if (!token || !deps.previewSecret) return null;
    if (!isValidPreviewToken(deps.previewSecret, tenantId, token, deps.now())) return null;
    const stored = await deps.admin.getThemeDraft(tenantId);
    const parsed = stored ? tenantThemeSchema.safeParse(stored.draft) : null;
    return parsed?.success ? parsed.data : null;
  };

  app.use('/:subdomain/*', async (c, next) => {
    const parsed = subdomainSchema.safeParse(c.req.param('subdomain'));
    if (!parsed.success) return apiError(c, 'invalid_request', 'Sous-domaine invalide');
    const tenant = await deps.tenants.findBySubdomain(parsed.data);
    if (!tenant) return apiError(c, 'not_found', 'Enseigne inconnue');
    if (tenant.status !== 'active') return apiError(c, 'tenant_suspended', 'Enseigne suspendue');
    c.set('tenant', tenant);
    await next();
  });

  app.get('/:subdomain/config', async (c) => {
    const tenant = c.get('tenant');
    // Aperçu du brouillon (lot 12) : jeton valide de cette enseigne, sinon version publiée, sans erreur.
    const draft = await previewDraft(tenant.id, c.req.query('preview'));
    const theme = draft ?? tenant.theme ?? DEFAULT_THEME;
    const body: TenantConfig = {
      tenant: { id: tenant.id, name: tenant.name, subdomain: tenant.subdomain },
      theme: {
        primaryColor: theme.primaryColor,
        mode: theme.mode,
        logoUrl: theme.logoUrl,
        tagline: theme.tagline,
        style: theme.style,
        loyaltyColor: theme.loyaltyColor ?? null,
        heroImageUrl: theme.heroImageUrl ?? null,
      },
    };
    if (draft) {
      c.header('Cache-Control', 'no-store');
      return c.json({ ...body, preview: true });
    }
    // Données publiques : cache court côté client et CDN, rafraîchi en arrière-plan.
    c.header('Cache-Control', 'public, max-age=60, stale-while-revalidate=300');
    return c.json(body);
  });

  app.get('/:subdomain/restaurants', async (c) => {
    const list = await deps.restaurants.listByTenant(c.get('tenant').id);
    c.header('Cache-Control', 'public, max-age=60');
    return c.json({ restaurants: list.map(toRestaurantDto) });
  });

  app.get('/:subdomain/restaurants/:restaurantId/menu', async (c) => {
    const restaurant = await deps.restaurants.findById(
      c.get('tenant').id,
      c.req.param('restaurantId'),
    );
    if (!restaurant || restaurant.status === 'closed') {
      return apiError(c, 'not_found', 'Restaurant inconnu');
    }
    try {
      const cached = await deps.menus.get({
        restaurantId: restaurant.id,
        splash360RestaurantId: restaurant.splash360Id,
        live: restaurant.splash360Live,
      });
      const overrides = await deps.admin.listMenuOverrides(c.get('tenant').id, restaurant.id);
      const mode = menuModeSchema.parse(c.req.query('mode'));
      const dto = toMenuDto(
        // Prix du mode choisi par le client (réponse de Splash360 du 26/11 : prixArray_c).
        menuForMode(cached.menu, mode),
        restaurant.id,
        cached.fetchedAt,
        cached.stale,
        overrides,
        // Badge « Promo » : promotions de catalogue en vigueur pour ce mode (lot 24).
        promotedProducts(cached.menu.catalogRules, mode, deps.now()),
      );
      c.header('Cache-Control', 'public, max-age=30');
      // Photos déjà copiées : adresse allégée (WebP, CDN) ; les autres sont copiées en arrière-plan.
      return c.json(deps.menuPhotos ? await deps.menuPhotos.rewrite(c.get('tenant').id, dto) : dto);
    } catch (error) {
      if (error instanceof MenuUnavailableError) {
        return apiError(c, 'menu_unavailable', 'Carte momentanément indisponible');
      }
      throw error;
    }
  });

  // `text` : conditions générales (versions installées de l'application) ; `documents` : les trois
  // documents publiés et leur version, ou la version du texte d'attente (lot 27, ADR 0033).
  app.get('/:subdomain/legal', async (c) => {
    const tenantId = c.get('tenant').id;
    const published = (await deps.legalDocuments?.current(tenantId)) ?? {};
    const legacy = await deps.admin.getLegalText(tenantId);
    const doc = (kind: LegalDocumentKind) => ({
      version: published[kind]?.version ?? DEFAULT_DOCUMENT_VERSIONS[kind],
      text: published[kind]?.body ?? (kind === 'terms' ? legacy : null),
    });
    const body: PublicLegal = {
      text: published.terms?.body ?? legacy,
      documents: {
        terms: doc('terms'),
        loyalty_rules: doc('loyalty_rules'),
        privacy: doc('privacy'),
      },
    };
    c.header('Cache-Control', 'public, max-age=300');
    return c.json(body);
  });

  registerOrderingRoutes(app, deps);
  registerPaymentRoutes(app, deps);
  registerLoyaltyRoutes(app, deps);
  registerAmbassadorRoutes(app, deps);
  registerCardRoutes(app, deps);
  registerProximityRoutes(app, deps);

  return app;
}
