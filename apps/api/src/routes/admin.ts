import type { LoyaltyProvider, YoufidRegistry, YoufidStore } from '@splash360/api-loyalty';
import { MenuUnavailableError, type MenuCache } from '@splash360/api-menu';
import {
  addDays,
  can,
  DEFAULT_DOCUMENT_VERSIONS,
  LEGAL_DOCUMENT_KINDS,
  type LegalDocumentKind,
  toLocal,
  canAssignRole,
  fromLocal,
  canEditRestaurantField,
  consentState,
  menuForMode,
  normalizePromoCode,
  roleNeedsRestaurant,
  validatePromoDefinition,
  promoEditProblem,
  canDeletePromo,
  type RestaurantField,
} from '@splash360/core';
import {
  ambassadorSettingsSchema,
  type AmbassadorSettingsDto,
  createTenantSchema,
  type GeocodeResults,
  inviteSchema,
  restaurantCreateSchema,
  restaurantUpdateSchema,
  type AdminRestaurant,
  type AdminOrder,
  type AdminOrdersPage,
  ORDER_HISTORY_PAGE,
  ordersHistoryQuerySchema,
  legalSchema,
  legalDocumentKindSchema,
  legalDocumentPublishSchema,
  type AdminLegalDocuments,
  pointsAdjustSchema,
  rewardCategoriesSchema,
  menuOverrideSchema,
  promoInputSchema,
  promoUpdateSchema,
  type AdminPromoDto,
  refundRequestSchema,
  settingsSchema,
  splash360StationSchema,
  type Splash360WebhookLog,
  staffUpdateSchema,
  statusChangeSchema,
  themeUpdateSchema,
  updateTenantSchema,
  type AdminMenu,
  type AdminOrderDetail,
  type ClubMemberDto,
  loyaltySettingsSchema,
  proximitySettingsSchema,
  type AdminProximityDto,
  type LoyaltyOperationDto,
  type LoyaltySettingsResponse,
  type Dashboard,
  type Me,
  type ThemeDraftState,
} from '@splash360/contracts';
import { DEFAULT_THEME, themeChanges } from '@splash360/theme';
import type {
  AmbassadorStore,
  AdminStore,
  LegalDocumentStore,
  MemberConsentStore,
  MemberSessionStore,
  StripeCustomerStore,
  PromoAdminStore,
  OperationsStore,
  OrderReader,
  ProximityStore,
  PaymentStore,
  Restaurant,
  RestaurantStore,
  Splash360WebhookStore,
  TenantStore,
  ThemeRecord,
} from '@splash360/db';
import { Hono, type Context } from 'hono';
import { z } from 'zod';
import {
  allow,
  requireStaff,
  shortReadCache,
  restaurantScope,
  type AdminEnv,
  type TokenVerifier,
} from '../admin/auth';
import type { AuthInviter } from '../admin/invite';
import { apiError } from '../errors';
import type { GeoProvider } from '../geo';
import {
  confirmAmbassadorEntry,
  markMentionReceived,
  rejectAmbassadorEntry,
  toAdminEntryDto,
} from '../loyalty/ambassador';
import { toMenuDto } from '../menu-dto';
import type { MenuPhotos } from '../menu-photos/mirror';
import { notifyStatus, type NotifyDeps } from '../notifications/service';
import { eraseLoyaltyMember } from '../loyalty/erasure';
import type { CardGateway } from '../payments/cards';
import type { PaymentGateway } from '../payments/gateway';
import { refundOrder } from '../payments/service';
import {
  checkLogo,
  LOGO_CONTENT_TYPES,
  logoPath,
  MAX_HERO_BYTES,
  MAX_LOGO_BYTES,
  type AssetStorage,
} from '../admin/logo';
import { createPreviewToken, PREVIEW_TTL_MS } from '../admin/theme-preview';

export interface AdminRoutesDeps extends NotifyDeps {
  readonly verifier: TokenVerifier;
  readonly admin: AdminStore;
  /** Codes promo de l'enseigne (lot 11) ; absent = page indisponible. */
  readonly promos?: PromoAdminStore | undefined;
  readonly tenants: TenantStore;
  readonly restaurants: RestaurantStore;
  readonly orders: OrderReader;
  readonly operations: OperationsStore;
  readonly payments: PaymentStore;
  readonly gateway: PaymentGateway | null;
  readonly menus: MenuCache;
  /** Club fidélité (Splash360 ou données de test) ; absent = pas de fidélité. */
  readonly loyalty?: LoyaltyProvider | undefined;
  /** Ambassadeur (lot 15, ADR 0019) ; absent = fonction indisponible. */
  readonly ambassador?: AmbassadorStore | undefined;
  /** Registre des opérations YouFID et réglages du programme (lot 21) ; absent = indisponible. */
  readonly loyaltyLedger?:
    | Pick<
        YoufidStore,
        'operationsToReview' | 'resolveOperation' | 'getProgramSettings' | 'saveProgramSettings'
      >
    | undefined;
  /** Notifications à proximité (lot 22, ADR 0027) ; absent = page indisponible. */
  readonly proximity?: ProximityStore | undefined;
  /** Effacement d'un membre (ADR 0028) : sessions révoquées, cartes enregistrées détachées. */
  readonly memberSessions?: MemberSessionStore | undefined;
  /**
   * Consentements des membres (ADR 0032) : affichés dans la liste du club aux rôles qui voient le
   * fichier clients, anonymisés à l'effacement.
   */
  readonly memberConsents?: MemberConsentStore | undefined;
  readonly cardGateway?: CardGateway | undefined;
  readonly stripeCustomers?: StripeCustomerStore | undefined;
  /** Comptes YouFID du serveur (lot 21) ; null : aucun compte configuré. */
  readonly youfid?: Pick<YoufidRegistry, 'has' | 'probe'> | null | undefined;
  /** URL publique du back-office (retours de l'inscription Stripe). */
  readonly adminUrl: string;
  /** Envoi des invitations Supabase Auth ; null : non configuré (aucun e-mail envoyé). */
  readonly inviter?: AuthInviter | null;
  /** Studio design (lot 12) : secret des liens d'aperçu du brouillon. */
  readonly previewSecret?: string;
  /** Stockage des logos téléversés ; null : téléversement indisponible (URL seulement). */
  readonly assets?: AssetStorage | null;
  /** API Splash360 réelle (ADR 0018) ; null : identifiants absents, démonstration seulement. */
  readonly splash360?: Splash360Probe | null | undefined;
  /** Webhooks Splash360 (lot 23) : journal et états de la caisse ; absent = désactivés. */
  readonly splash360Webhooks?: Splash360WebhookStore | undefined;
  /** Secrets de signature des webhooks posés sur le serveur. */
  readonly splash360WebhooksConfigured?: boolean | undefined;
  /** Documents légaux publiés par l'enseigne (lot 27) ; absent = champ historique seulement. */
  readonly legalDocuments?: LegalDocumentStore | undefined;
  /** Géocodeur (Base Adresse Nationale) : position d'un restaurant depuis son adresse (lot 27). */
  readonly geo?: GeoProvider | undefined;
  readonly now?: (() => Date) | undefined;
  /** Photos allégées (ADR 0034), aussi dans l'aperçu de la carte ; absent : adresses d'origine. */
  readonly menuPhotos?: MenuPhotos | null | undefined;
}

/** Test de connexion à Splash360 depuis le back-office : jeton, puis lecture de la carte. */
export interface Splash360Probe {
  probe(): Promise<{ products: number; categories: number }>;
  /** Carte brute renvoyée par Splash360 (catalogue, sans donnée personnelle), pour le diagnostic. */
  rawMenu?(): Promise<unknown>;
  /**
   * Quelques ventes brutes d'une journée (export des ventes, lot 19), pour découvrir leur format.
   * Rejette avec `retryAfterMs` si l'export a déjà été appelé dans la minute.
   */
  rawSales?(date: string, pageSize?: number, page?: number): Promise<unknown>;
}

type C = Context<AdminEnv>;

/** Attente imposée par Splash360 (export des ventes), lue sans dépendre de la classe d'erreur. */
function retryAfterMsOf(error: unknown): number | null {
  if (typeof error !== 'object' || error === null || !('retryAfterMs' in error)) return null;
  const wait = error.retryAfterMs;
  return typeof wait === 'number' && wait > 0 ? wait : null;
}

async function body<T extends z.ZodType>(c: C, schema: T): Promise<z.infer<T> | null> {
  const parsed = schema.safeParse(await c.req.json().catch(() => null));
  return parsed.success ? parsed.data : null;
}

/** Routes du back-office (section 6, ADR 0005). Chaque action sensible est journalisée. */
export function adminRoutes(deps: AdminRoutesDeps) {
  const app = new Hono<AdminEnv>();
  app.use('*', requireStaff(deps));
  app.use('*', shortReadCache());

  const ctx = (c: C) => c.get('admin');
  const tenantId = (c: C) => ctx(c).tenant?.id ?? '';
  const audit = (c: C, action: string, target: string | null, detail?: Record<string, unknown>) =>
    deps.admin.audit({
      tenantId: ctx(c).tenant?.id ?? null,
      actor: ctx(c).staff,
      action,
      target,
      detail: detail ?? null,
    });

  /**
   * Invitation par e-mail (lien « Choisir mon mot de passe »). Un échec n'annule pas le compte :
   * il est signalé (invitationSent: false) et journalisé, l'invitation peut être renvoyée.
   */
  async function sendInvite(c: C, tenant: string | null, email: string): Promise<boolean> {
    if (!deps.inviter) return false;
    const outcome = await deps.inviter.invite(email);
    await deps.admin.audit({
      tenantId: tenant,
      actor: ctx(c).staff,
      action: outcome === 'failed' ? 'staff.invite_failed' : 'staff.invite_sent',
      target: email,
      detail: { outcome },
    });
    return outcome !== 'failed';
  }

  /** Restaurant de l'enseigne courante, dans le périmètre de l'utilisateur. */
  async function restaurantFor(c: C, id: string) {
    const scope = restaurantScope(ctx(c));
    if (scope && scope !== id) return null;
    return deps.restaurants.findById(tenantId(c), id);
  }

  app.get('/me', (c) => {
    const { staff, tenant } = ctx(c);
    const me: Me = {
      email: staff.email,
      name: staff.name,
      role: staff.role,
      tenant: tenant
        ? {
            id: tenant.id,
            name: tenant.name,
            subdomain: tenant.subdomain,
            logoUrl: tenant.theme?.logoUrl ?? null,
            primaryColor: tenant.theme?.primaryColor ?? '#3730A3',
            status: tenant.status,
          }
        : null,
      restaurantId: staff.restaurantId,
    };
    return c.json(me);
  });

  // ——— Enseignes (super-administrateur Splash360) ———
  app.get(
    '/tenants',
    async (c) => allow(c, 'platform', false) ?? c.json({ tenants: await deps.admin.listTenants() }),
  );

  app.post('/tenants', async (c) => {
    const denied = allow(c, 'platform', false);
    if (denied) return denied;
    const input = await body(c, createTenantSchema);
    if (!input) return apiError(c, 'invalid_request', 'Enseigne invalide');
    try {
      const created = await deps.admin.createTenant(input);
      await deps.admin.audit({
        tenantId: created.tenantId,
        actor: ctx(c).staff,
        action: 'tenant.create',
        target: input.subdomain,
      });
      const invitationSent = await sendInvite(c, created.tenantId, input.adminEmail);
      return c.json({ ...created, invitationSent }, 201);
    } catch {
      return apiError(c, 'conflict', 'Sous-domaine ou identifiant Splash360 déjà utilisé');
    }
  });

  app.patch('/tenants/:id', async (c) => {
    const denied = allow(c, 'platform', false);
    if (denied) return denied;
    const input = await body(c, updateTenantSchema);
    if (!input) return apiError(c, 'invalid_request', 'Modification invalide');
    const updated = await deps.admin.updateTenant(c.req.param('id'), input);
    if (updated === 'conflict')
      return apiError(c, 'conflict', 'Identifiant Splash360 déjà utilisé par une autre enseigne');
    if (!updated) return apiError(c, 'not_found', 'Enseigne inconnue');
    await deps.admin.audit({
      tenantId: c.req.param('id'),
      actor: ctx(c).staff,
      action: 'tenant.update',
      target: c.req.param('id'),
      detail: input,
    });
    return c.body(null, 204);
  });

  // Diagnostic YouFID (lot 21) : connexion du marchand puis lecture des cadeaux, sans secret.
  app.post('/tenants/:id/youfid/test', async (c) => {
    const denied = allow(c, 'platform', false);
    if (denied) return denied;
    const target = await deps.tenants.findById(c.req.param('id'));
    if (!target) return apiError(c, 'not_found', 'Enseigne inconnue');
    const probe = deps.youfid?.probe(target.subdomain) ?? null;
    if (!probe) {
      return c.json({
        ok: false,
        message: 'Aucun compte YouFID pour cette enseigne (YOUFID_ACCOUNTS)',
      });
    }
    const audited = (detail: Record<string, unknown>) =>
      deps.admin.audit({
        tenantId: target.id,
        actor: ctx(c).staff,
        action: 'youfid.test',
        target: target.subdomain,
        detail,
      });
    try {
      const r = await probe;
      await audited({ ok: true, merchantId: r.merchantId });
      return c.json({ ok: true, ...r });
    } catch (error) {
      // Détail technique au journal d'audit seulement (jamais d'identifiant ni de corps).
      const detail = error instanceof Error ? error.message : String(error);
      await audited({ ok: false, detail: detail.slice(0, 300) });
      return c.json({ ok: false, message: 'Connexion à YouFID impossible' });
    }
  });

  app.delete('/tenants/:id', async (c) => {
    const denied = allow(c, 'platform', false);
    if (denied) return denied;
    const id = c.req.param('id');
    const result = await deps.admin.deleteTenant(id);
    if (result === 'not_found') return apiError(c, 'not_found', 'Enseigne inconnue');
    if (result === 'has_orders')
      return apiError(c, 'conflict', 'Cette enseigne a des commandes : bloquez-la plutôt');
    // L'enseigne et son journal ont disparu : la trace reste au niveau de la plateforme.
    await deps.admin.audit({
      tenantId: null,
      actor: ctx(c).staff,
      action: 'tenant.delete',
      target: id,
    });
    return c.body(null, 204);
  });

  // ——— Restaurants ———
  const toAdminRestaurant = (
    r: Restaurant,
    stock: Record<string, { unavailable: number; deliveryPrices: number }>,
  ): AdminRestaurant => ({
    id: r.id,
    name: r.name,
    city: r.city,
    status: r.status,
    stripeAccountId: r.stripeAccountId,
    stripeChargesEnabled: r.stripeChargesEnabled,
    splash360Live: r.splash360Live,
    splash360StationId: r.splash360StationId ?? null,
    stock: stock[r.id] ?? { unavailable: 0, deliveryPrices: 0 },
    addressLine: r.addressLine,
    postalCode: r.postalCode,
    latitude: r.latitude,
    longitude: r.longitude,
    splash360Id: r.splash360Id,
  });

  // `?all=1` (page Restaurants, lot 27) : les restaurants fermés aussi.
  app.get('/restaurants', async (c) => {
    const denied = allow(c, 'orders');
    if (denied) return denied;
    const scope = restaurantScope(ctx(c));
    const includeClosed =
      c.req.query('all') === '1' && can(ctx(c).staff.role, 'restaurants.settings');
    const list = (await deps.restaurants.listByTenant(tenantId(c), { includeClosed })).filter(
      (r) => !scope || r.id === scope,
    );
    const stock = (await deps.splash360Webhooks?.countOverrides(tenantId(c))) ?? {};
    return c.json({
      restaurants: list.map((r) => toAdminRestaurant(r, stock)),
      splash360Configured: Boolean(deps.splash360),
    });
  });

  // Création d'un restaurant (lot 27, ADR 0033) : Splash360 seulement (identifiant Splash360).
  app.post('/restaurants', async (c) => {
    const denied = allow(c, 'platform');
    if (denied) return denied;
    const parsed = restaurantCreateSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success)
      return apiError(c, 'invalid_request', parsed.error.issues[0]?.message ?? 'Fiche invalide');
    const created = await deps.restaurants.create(tenantId(c), parsed.data);
    if (created === 'conflict')
      return apiError(c, 'conflict', 'Cet identifiant Splash360 est déjà utilisé dans l’enseigne');
    await audit(c, 'restaurant.create', created.id, { ...parsed.data });
    return c.json(toAdminRestaurant(created, {}), 201);
  });

  // Modification de la fiche : l'enseigne règle nom, adresse et position ; Splash360 tout.
  app.patch('/restaurants/:id', async (c) => {
    const denied = allow(c, 'restaurants.settings');
    if (denied) return denied;
    const parsed = restaurantUpdateSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success)
      return apiError(c, 'invalid_request', parsed.error.issues[0]?.message ?? 'Fiche invalide');
    const patch = parsed.data;
    const role = ctx(c).staff.role;
    const fields = (Object.keys(patch) as RestaurantField[]).filter((k) => patch[k] !== undefined);
    if (fields.some((f) => !canEditRestaurantField(role, f)))
      return apiError(c, 'forbidden', 'Identifiant Splash360 et fermeture : réservés à Splash360');
    const before = await restaurantFor(c, c.req.param('id'));
    if (!before) return apiError(c, 'not_found', 'Restaurant inconnu');
    const after = await deps.restaurants.update(tenantId(c), before.id, patch);
    if (after === 'not_found') return apiError(c, 'not_found', 'Restaurant inconnu');
    if (after === 'conflict')
      return apiError(c, 'conflict', 'Cet identifiant Splash360 est déjà utilisé dans l’enseigne');
    // La carte d'un autre identifiant Splash360 n'est plus celle en cache.
    if (patch.splash360Id !== undefined && patch.splash360Id !== before.splash360Id)
      deps.menus.invalidate(before.id);
    const changes = Object.fromEntries(
      fields
        .filter((f) => before[f] !== after[f])
        .map((f) => [f, { from: before[f] ?? null, to: after[f] ?? null }]),
    );
    const action =
      patch.status === 'closed' && before.status !== 'closed'
        ? 'restaurant.close'
        : before.status === 'closed' && patch.status !== undefined && patch.status !== 'closed'
          ? 'restaurant.reopen'
          : 'restaurant.update';
    await audit(c, action, before.id, { changes });
    const stock = (await deps.splash360Webhooks?.countOverrides(tenantId(c))) ?? {};
    return c.json(toAdminRestaurant(after, stock));
  });

  // Suppression : seulement sans commande (sinon on le ferme), comme pour une enseigne.
  app.delete('/restaurants/:id', async (c) => {
    const denied = allow(c, 'platform');
    if (denied) return denied;
    const id = c.req.param('id');
    const result = await deps.restaurants.remove(tenantId(c), id);
    if (result === 'not_found') return apiError(c, 'not_found', 'Restaurant inconnu');
    if (result === 'has_orders')
      return apiError(c, 'conflict', 'Ce restaurant a des commandes : fermez-le plutôt');
    deps.menus.invalidate(id);
    await audit(c, 'restaurant.delete', id);
    return c.body(null, 204);
  });

  // Position d'un restaurant depuis son adresse (Base Adresse Nationale, côté serveur).
  app.get('/geocode', async (c) => {
    const denied = allow(c, 'restaurants.settings');
    if (denied) return denied;
    const q = c.req.query('q')?.trim().slice(0, 200) ?? '';
    if (q.length < 3) return apiError(c, 'invalid_request', 'Adresse trop courte');
    if (!deps.geo) return apiError(c, 'not_found', 'Géocodeur indisponible');
    try {
      const exact = await deps.geo.search(q, 'address');
      const results = exact.length > 0 ? exact : await deps.geo.search(q, 'place');
      const body: GeocodeResults = { results };
      return c.json(body);
    } catch {
      return apiError(c, 'internal_error', 'Géocodeur momentanément indisponible');
    }
  });

  // ——— Caisse et carte Splash360 (lot 14, ADR 0018) ———
  app.post('/restaurants/:id/splash360', async (c) => {
    // Les accès Splash360 du serveur appartiennent à un restaurant réel : seul le super-administrateur
    // choisit le restaurant branché (audit du 25/11, M3).
    const denied = allow(c, 'platform');
    if (denied) return denied;
    const input = await body(c, z.object({ live: z.boolean() }));
    const restaurant = await restaurantFor(c, c.req.param('id'));
    if (!input || !restaurant) return apiError(c, 'not_found', 'Restaurant inconnu');
    if (input.live && !deps.splash360) {
      return apiError(c, 'conflict', 'Identifiants Splash360 absents du serveur');
    }
    const changed = await deps.restaurants.setSplash360Live(tenantId(c), restaurant.id, input.live);
    if (!changed) {
      return apiError(
        c,
        'conflict',
        'Les accès Splash360 du serveur sont déjà branchés sur un autre restaurant (un accès par restaurant)',
      );
    }
    deps.menus.invalidate(restaurant.id);
    await audit(c, input.live ? 'splash360.connect' : 'splash360.disconnect', restaurant.id);
    return c.body(null, 204);
  });

  // Station Splash360 des webhooks (lot 23, ADR 0029) : réglée par le super-administrateur.
  app.put('/restaurants/:id/splash360/station', async (c) => {
    const denied = allow(c, 'platform');
    if (denied) return denied;
    const input = await body(c, splash360StationSchema);
    if (!input) return apiError(c, 'invalid_request', 'Identifiant de station invalide');
    const restaurant = await restaurantFor(c, c.req.param('id'));
    if (!restaurant) return apiError(c, 'not_found', 'Restaurant inconnu');
    const result = await deps.restaurants.setSplash360Station(
      tenantId(c),
      restaurant.id,
      input.stationId,
    );
    if (result === 'not_found') return apiError(c, 'not_found', 'Restaurant inconnu');
    if (result === 'taken')
      return apiError(c, 'conflict', 'Cette station est déjà rattachée à un autre restaurant');
    deps.menus.invalidate(restaurant.id);
    await audit(c, 'splash360.station', restaurant.id, { stationId: input.stationId });
    return c.body(null, 204);
  });

  // Journal « Webhooks reçus » (lot 23) : 100 derniers appels, toutes stations, sans donnée
  // personnelle ; sert à rattacher une station inconnue à son restaurant.
  app.get('/splash360/webhooks', async (c) => {
    const denied = allow(c, 'platform', false);
    if (denied) return denied;
    const receipts = (await deps.splash360Webhooks?.recent(100)) ?? [];
    const log: Splash360WebhookLog = {
      configured: Boolean(deps.splash360WebhooksConfigured && deps.splash360Webhooks),
      receipts: receipts.map((r) => ({
        webhookId: r.webhookId,
        event: r.event,
        stationId: r.stationId,
        restaurantId: r.restaurantId,
        outcome: r.outcome,
        summary: { ...r.summary },
        receivedAt: r.receivedAt,
        processedAt: r.processedAt,
      })),
    };
    c.header('Cache-Control', 'no-store');
    return c.json(log);
  });

  // Teste les identifiants Splash360 du serveur (jeton, puis lecture de leur carte) : le même
  // résultat pour tous les restaurants ; le restaurant ne sert qu'au journal (lot 27).
  app.post('/restaurants/:id/splash360/test', async (c) => {
    const denied = allow(c, 'payments');
    if (denied) return denied;
    const restaurant = await restaurantFor(c, c.req.param('id'));
    if (!restaurant) return apiError(c, 'not_found', 'Restaurant inconnu');
    if (!deps.splash360) {
      return c.json({ ok: false, message: 'Identifiants Splash360 absents du serveur' });
    }
    try {
      const result = await deps.splash360.probe();
      await audit(c, 'splash360.test', restaurant.id, { ok: true });
      return c.json({ ok: true, ...result });
    } catch (error) {
      // Détail technique gardé au journal d'audit, jamais renvoyé tel quel (audit du 25/11).
      const detail = error instanceof Error ? error.message : String(error);
      await audit(c, 'splash360.test', restaurant.id, { ok: false, detail: detail.slice(0, 300) });
      return c.json({ ok: false, message: 'Connexion à Splash360 impossible' });
    }
  });

  // Diagnostic de la carte Splash360 (lot 19) : réponse brute, réservée au super-administrateur.
  app.get('/restaurants/:id/splash360/menu-raw', async (c) => {
    const denied = allow(c, 'platform', false);
    if (denied) return denied;
    if (!deps.splash360?.rawMenu) return apiError(c, 'not_found', 'Identifiants Splash360 absents');
    try {
      const raw = await deps.splash360.rawMenu();
      await audit(c, 'splash360.menu_raw', c.req.param('id'));
      c.header('Cache-Control', 'no-store');
      return c.json(raw);
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      await audit(c, 'splash360.menu_raw', c.req.param('id'), {
        ok: false,
        detail: detail.slice(0, 300),
      });
      return apiError(c, 'menu_unavailable', 'Carte Splash360 indisponible');
    }
  });

  // Diagnostic de l'export des ventes Splash360 (lot 19) : 5 ventes au plus, super-administrateur.
  // Splash360 n'accepte qu'un appel par minute et par identifiant client (ADR 0024).
  app.get('/restaurants/:id/splash360/sales-raw', async (c) => {
    const denied = allow(c, 'platform', false);
    if (denied) return denied;
    if (!deps.splash360?.rawSales)
      return apiError(c, 'not_found', 'Identifiants Splash360 absents');
    const date = c.req.query('date') ?? '';
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      return apiError(c, 'invalid_request', 'Date attendue au format AAAA-MM-JJ');
    }
    try {
      const size = Number(c.req.query('pageSize') ?? '5');
      const pageSize = Number.isInteger(size) && size >= 1 && size <= 100 ? size : 5;
      const p = Number(c.req.query('page') ?? '0');
      const page = Number.isInteger(p) && p >= 0 && p <= 1000 ? p : 0;
      const raw = await deps.splash360.rawSales(date, pageSize, page);
      await audit(c, 'splash360.sales_raw', c.req.param('id'), { date });
      c.header('Cache-Control', 'no-store');
      return c.json(raw);
    } catch (error) {
      const wait = retryAfterMsOf(error);
      if (wait !== null) {
        c.header('Retry-After', String(Math.ceil(wait / 1000)));
        return apiError(c, 'rate_limited', 'Export des ventes : un appel par minute');
      }
      const detail = error instanceof Error ? error.message : String(error);
      await audit(c, 'splash360.sales_raw', c.req.param('id'), {
        ok: false,
        detail: detail.slice(0, 300),
      });
      return apiError(c, 'menu_unavailable', 'Export des ventes Splash360 indisponible');
    }
  });

  app.post('/restaurants/:id/pause', async (c) => {
    const denied = allow(c, 'menu.pause');
    if (denied) return denied;
    const input = await body(c, z.object({ paused: z.boolean() }));
    const restaurant = await restaurantFor(c, c.req.param('id'));
    if (!input || !restaurant) return apiError(c, 'not_found', 'Restaurant inconnu');
    await deps.admin.setRestaurantStatus(
      tenantId(c),
      restaurant.id,
      input.paused ? 'paused' : 'active',
    );
    await audit(c, input.paused ? 'restaurant.pause' : 'restaurant.resume', restaurant.id);
    return c.body(null, 204);
  });

  app.post('/restaurants/:id/stripe/onboarding', async (c) => {
    const denied = allow(c, 'payments');
    if (denied) return denied;
    if (!deps.gateway) return apiError(c, 'payments_unavailable', 'Stripe non configuré');
    const restaurant = await restaurantFor(c, c.req.param('id'));
    if (!restaurant) return apiError(c, 'not_found', 'Restaurant inconnu');
    let accountId = restaurant.stripeAccountId;
    if (!accountId) {
      accountId = await deps.gateway.createConnectedAccount({
        restaurantId: restaurant.id,
        tenantId: tenantId(c),
        email: ctx(c).staff.email,
        businessName: restaurant.name,
      });
      await deps.restaurants.setStripeAccount(tenantId(c), restaurant.id, accountId);
    }
    const back = `${deps.adminUrl}/paiement?restaurant=${restaurant.id}`;
    const url = await deps.gateway.createOnboardingLink(accountId, {
      refreshUrl: back,
      returnUrl: back,
    });
    await audit(c, 'stripe.onboarding', restaurant.id, { accountId });
    return c.json({ url });
  });

  // Tableau de bord Stripe du restaurant (lot 27) : remboursements, virements, litiges.
  app.post('/restaurants/:id/stripe/dashboard', async (c) => {
    const denied = allow(c, 'payments');
    if (denied) return denied;
    if (!deps.gateway) return apiError(c, 'payments_unavailable', 'Stripe non configuré');
    const restaurant = await restaurantFor(c, c.req.param('id'));
    if (!restaurant) return apiError(c, 'not_found', 'Restaurant inconnu');
    if (!restaurant.stripeAccountId)
      return apiError(c, 'conflict', 'Pas encore de compte Stripe : terminez l’inscription');
    const link = await deps.gateway.createDashboardLink(restaurant.stripeAccountId);
    if (!link) return apiError(c, 'conflict', 'Ce compte Stripe n’a pas de tableau de bord');
    await audit(c, 'stripe.dashboard', restaurant.id, { kind: link.kind });
    c.header('Cache-Control', 'no-store');
    return c.json(link);
  });

  // ——— Commandes ———
  // Tableau (par heure prévue, 200 au plus) ou historique (lot 27) : `sort=recent`, recherche
  // `q`, période `from`/`to` (jours à l'heure de Paris), pages de 50 (`page`).
  app.get('/orders', async (c) => {
    const denied = allow(c, 'orders');
    if (denied) return denied;
    const statuses = c.req.query('status')?.split(',').filter(Boolean);
    const since = c.req.query('since');
    const history = ordersHistoryQuerySchema.safeParse({
      q: c.req.query('q') || undefined,
      from: c.req.query('from') || undefined,
      to: c.req.query('to') || undefined,
      page: c.req.query('page') || undefined,
      sort: c.req.query('sort') || undefined,
    });
    if (!history.success) return apiError(c, 'invalid_request', 'Recherche invalide');
    const h = history.data;
    const recent = h.sort === 'recent';
    const pageSize = recent ? ORDER_HISTORY_PAGE : 200;
    const scope = restaurantScope(ctx(c));
    const found = await deps.admin.listOrders(tenantId(c), {
      restaurantId: scope ?? c.req.query('restaurantId'),
      statuses,
      since: since && !Number.isNaN(Date.parse(since)) ? new Date(since) : undefined,
      search: h.q,
      from: h.from ? fromLocal(h.from, 0, 'Europe/Paris') : undefined,
      to: h.to ? fromLocal(addDays(h.to, 1), 0, 'Europe/Paris') : undefined,
      sort: recent ? 'recent' : 'estimated',
      offset: recent ? (h.page ?? 0) * pageSize : 0,
      // Une de plus : dit s'il reste une page.
      limit: recent ? pageSize + 1 : pageSize,
    });
    const body: AdminOrdersPage = {
      orders: found.slice(0, pageSize).map((o) => ({
        ...o,
        status: o.status as AdminOrder['status'],
      })),
      hasMore: recent && found.length > pageSize,
    };
    c.header('Cache-Control', 'no-store');
    return c.json(body);
  });

  app.get('/orders/:id', async (c) => {
    const denied = allow(c, 'orders');
    if (denied) return denied;
    const d = await deps.orders.getOrderDetail(tenantId(c), c.req.param('id'));
    const scope = restaurantScope(ctx(c));
    if (!d || (scope && d.restaurantId !== scope))
      return apiError(c, 'not_found', 'Commande inconnue');
    const detail: AdminOrderDetail = {
      id: d.id,
      number: d.number,
      restaurantId: d.restaurantId,
      status: d.status as AdminOrderDetail['status'],
      mode: d.mode,
      estimatedAt: d.estimatedAt,
      scheduled: d.requestedSlot !== null,
      totals: d.totals,
      refundedCents: d.refundedCents,
      customer: d.customer,
      deliveryAddress: d.deliveryAddress,
      lines: d.lines.map((l) => ({
        name: l.name,
        quantity: l.quantity,
        totalCents: l.totalCents,
        options: l.options.map((o) => o.name),
        note: l.note,
        discounts: (l.discounts ?? []).map((x) => ({
          name: x.name,
          units: x.units,
          cents: x.unitDiscountCents * x.units,
        })),
      })),
      adjustments: (d.catalogAdjustments ?? []).map((a) => ({
        name: a.name,
        kind: a.kind,
        cents: a.cents,
      })),
      history: d.events.map((e) => ({ ...e })),
    };
    return c.json(detail);
  });

  app.post('/orders/:id/status', async (c) => {
    const denied = allow(c, 'orders');
    if (denied) return denied;
    const input = await body(c, statusChangeSchema);
    if (!input) return apiError(c, 'invalid_request', 'Statut invalide');
    const d = await deps.orders.getOrderDetail(tenantId(c), c.req.param('id'));
    const scope = restaurantScope(ctx(c));
    if (!d || (scope && d.restaurantId !== scope))
      return apiError(c, 'not_found', 'Commande inconnue');
    const change = await deps.operations.changeStatus(
      tenantId(c),
      d.id,
      input.status,
      `staff:${ctx(c).staff.id}`,
    );
    if (!change.ok) return apiError(c, 'conflict', `Changement impossible (${change.error})`);
    if (input.status === 'cancelled') await audit(c, 'order.cancel', d.id, { number: d.number });
    await notifyStatus(deps, tenantId(c), d.id, input.status);
    return c.json({ status: input.status });
  });

  app.post('/orders/:id/refund', async (c) => {
    const denied = allow(c, 'orders.refund');
    if (denied) return denied;
    const input = await body(c, refundRequestSchema);
    if (!input) return apiError(c, 'invalid_request', 'Montant invalide');
    const result = await refundOrder(
      { payments: deps.payments, gateway: deps.gateway },
      {
        tenantId: tenantId(c),
        orderId: c.req.param('id'),
        amountCents: input.amountCents,
        actor: `staff:${ctx(c).staff.id}`,
        requestId: input.requestId,
      },
    );
    if (!result.ok) {
      if (result.error === 'not_found') return apiError(c, 'not_found', 'Commande inconnue');
      if (result.error === 'payments_unavailable')
        return apiError(c, 'payments_unavailable', 'Stripe non configuré');
      return apiError(
        c,
        'conflict',
        result.error === 'amount_too_high'
          ? 'Montant supérieur au reste à rembourser'
          : 'Commande non remboursable',
      );
    }
    await audit(c, 'order.refund', c.req.param('id'), { amountCents: input.amountCents });
    return c.json(result);
  });

  app.get('/alerts', async (c) => {
    const denied = allow(c, 'orders');
    if (denied) return denied;
    const scope = restaurantScope(ctx(c));
    return c.json({
      alerts: await deps.operations.listFailedDispatches(tenantId(c), scope),
      // Annulées ici, peut-être « en attente » en caisse : seule la caisse peut les annuler.
      posToCancel: await deps.operations.listPosToCancel(tenantId(c), scope),
    });
  });

  app.post('/orders/:id/dispatch-retry', async (c) => {
    const denied = allow(c, 'orders');
    if (denied) return denied;
    if (
      !(await deps.operations.retryDispatch(
        tenantId(c),
        c.req.param('id'),
        restaurantScope(ctx(c)),
      ))
    )
      return apiError(c, 'not_found', 'Aucun envoi en échec');
    await audit(c, 'order.dispatch_retry', c.req.param('id'));
    return c.body(null, 204);
  });

  // ——— Design ———
  // Lot 27 : l'ancienne publication directe (GET/PUT /theme) est retirée, aucun client ne
  // l'appelait plus ; le studio passe par le brouillon et la publication (ADR 0016, 0033).

  // ——— Studio design (lot 12, ADR 0016) : brouillon, aperçu, publication ———
  const liveTheme = async (c: C): Promise<ThemeRecord> =>
    (await deps.admin.getTheme(tenantId(c))) ?? {
      ...DEFAULT_THEME,
      loyaltyColor: null,
      heroImageUrl: null,
    };
  /** Brouillon valide, ou null (absent, ou devenu invalide après une évolution du contrat). */
  const draftTheme = async (c: C) => {
    const stored = await deps.admin.getThemeDraft(tenantId(c));
    const parsed = stored ? themeUpdateSchema.safeParse(stored.draft) : null;
    return parsed?.success && stored ? { theme: parsed.data, updatedAt: stored.updatedAt } : null;
  };

  app.get('/theme/draft', async (c) => {
    const denied = allow(c, 'design');
    if (denied) return denied;
    const draft = await draftTheme(c);
    const state: ThemeDraftState = {
      live: await liveTheme(c),
      draft: draft?.theme ?? null,
      draftUpdatedAt: draft?.updatedAt ?? null,
    };
    return c.json(state);
  });

  app.put('/theme/draft', async (c) => {
    const denied = allow(c, 'design');
    if (denied) return denied;
    const input = await body(c, themeUpdateSchema);
    if (!input) return apiError(c, 'invalid_request', 'Design invalide');
    await deps.admin.setThemeDraft(tenantId(c), input);
    return c.body(null, 204);
  });

  app.post('/theme/discard', async (c) => {
    const denied = allow(c, 'design');
    if (denied) return denied;
    await deps.admin.setThemeDraft(tenantId(c), null);
    await audit(c, 'theme.discard', null);
    return c.body(null, 204);
  });

  app.post('/theme/publish', async (c) => {
    const denied = allow(c, 'design');
    if (denied) return denied;
    const draft = await draftTheme(c);
    if (!draft) return apiError(c, 'conflict', 'Aucun brouillon à publier');
    const changes = themeChanges(await liveTheme(c), draft.theme);
    await deps.admin.publishTheme(tenantId(c), draft.theme);
    await audit(c, 'theme.publish', null, { changes });
    return c.json({ changes });
  });

  app.post('/theme/preview-link', async (c) => {
    const denied = allow(c, 'design');
    if (denied) return denied;
    if (!deps.previewSecret) return apiError(c, 'not_found', 'Aperçu indisponible');
    const now = deps.now?.() ?? new Date();
    const token = createPreviewToken(deps.previewSecret, tenantId(c), now);
    return c.json({ token, expiresAt: new Date(now.getTime() + PREVIEW_TTL_MS).toISOString() });
  });

  app.post('/theme/logo', async (c) => {
    const denied = allow(c, 'design');
    if (denied) return denied;
    if (!deps.assets) return apiError(c, 'storage_unavailable', 'Téléversement indisponible');
    const declared = Number(c.req.header('Content-Length') ?? '0');
    if (declared > MAX_LOGO_BYTES)
      return apiError(c, 'payload_too_large', 'Logo trop lourd : 2 Mo maximum');
    const bytes = new Uint8Array(await c.req.arrayBuffer());
    const check = checkLogo(bytes);
    if (!check.ok) {
      if (check.error === 'logo_too_large')
        return apiError(c, 'payload_too_large', 'Logo trop lourd : 2 Mo maximum');
      return apiError(c, 'invalid_request', 'Format non accepté : PNG, JPEG ou WebP');
    }
    let logoUrl: string;
    try {
      logoUrl = await deps.assets.put(
        logoPath(tenantId(c), bytes, check.format),
        bytes,
        LOGO_CONTENT_TYPES[check.format],
      );
    } catch {
      return apiError(c, 'storage_unavailable', 'Stockage du logo momentanément indisponible');
    }
    const base = (await draftTheme(c))?.theme ?? (await liveTheme(c));
    await deps.admin.setThemeDraft(tenantId(c), { ...base, logoUrl });
    await audit(c, 'theme.logo_upload', null, { logoUrl, bytes: bytes.length });
    return c.json({ logoUrl }, 201);
  });

  // Visuel d'accueil (ADR 0035) : affiche de campagne mise au brouillon, publiée comme le reste.
  const heroTooLarge = (c: C) =>
    apiError(c, 'payload_too_large', 'Visuel trop lourd : 3 Mo maximum');

  app.post('/theme/hero', async (c) => {
    const denied = allow(c, 'design');
    if (denied) return denied;
    if (!deps.assets) return apiError(c, 'storage_unavailable', 'Téléversement indisponible');
    if (Number(c.req.header('Content-Length') ?? '0') > MAX_HERO_BYTES) return heroTooLarge(c);
    const bytes = new Uint8Array(await c.req.arrayBuffer());
    const check = checkLogo(bytes, MAX_HERO_BYTES);
    if (!check.ok) {
      if (check.error === 'logo_too_large') return heroTooLarge(c);
      return apiError(c, 'invalid_request', 'Format non accepté : PNG, JPEG ou WebP');
    }
    let heroImageUrl: string;
    try {
      heroImageUrl = await deps.assets.put(
        logoPath(tenantId(c), bytes, check.format, 'hero'),
        bytes,
        LOGO_CONTENT_TYPES[check.format],
      );
    } catch {
      return apiError(c, 'storage_unavailable', 'Stockage du visuel momentanément indisponible');
    }
    const base = (await draftTheme(c))?.theme ?? (await liveTheme(c));
    await deps.admin.setThemeDraft(tenantId(c), { ...base, heroImageUrl });
    await audit(c, 'theme.hero_upload', null, { heroImageUrl, bytes: bytes.length });
    return c.json({ heroImageUrl }, 201);
  });

  // Retrait du visuel : le brouillon revient au produit à la une (effectif à la publication).
  app.delete('/theme/hero', async (c) => {
    const denied = allow(c, 'design');
    if (denied) return denied;
    const base = (await draftTheme(c))?.theme ?? (await liveTheme(c));
    await deps.admin.setThemeDraft(tenantId(c), { ...base, heroImageUrl: null });
    await audit(c, 'theme.hero_remove', null);
    return c.body(null, 204);
  });

  // ——— Documents légaux (lot 27, ADR 0033) : versions publiées par l'enseigne ———
  const today = () => toLocal(deps.now?.() ?? new Date(), 'Europe/Paris').date;

  /** Publie un document s'il change ; journalisé. Les conditions générales gardent le champ historique. */
  async function publishLegal(c: C, kind: LegalDocumentKind, text: string) {
    const store = deps.legalDocuments;
    if (!store) return null;
    const current = (await store.current(tenantId(c)))[kind];
    if (current && current.body === text) return { doc: current, published: false };
    const doc = await store.publish({
      tenantId: tenantId(c),
      kind,
      body: text,
      publishedBy: ctx(c).staff.email,
      today: today(),
    });
    if (kind === 'terms') await deps.admin.setLegalText(tenantId(c), text);
    await audit(c, 'legal.publish', kind, { version: doc.version, length: text.length });
    return { doc, published: true };
  }

  // Champ historique (conditions générales) : lu et écrit par les anciennes versions du back-office.
  app.get('/legal', async (c) => {
    const denied = allow(c, 'design');
    if (denied) return denied;
    const terms = (await deps.legalDocuments?.current(tenantId(c)))?.terms;
    return c.json({ text: terms?.body ?? (await deps.admin.getLegalText(tenantId(c))) });
  });

  app.put('/legal', async (c) => {
    const denied = allow(c, 'design');
    if (denied) return denied;
    const input = await body(c, legalSchema);
    if (!input) return apiError(c, 'invalid_request', 'Texte invalide');
    const text = input.text?.trim() ?? '';
    if (text && deps.legalDocuments) {
      await publishLegal(c, 'terms', text);
      return c.body(null, 204);
    }
    await deps.admin.setLegalText(tenantId(c), text || null);
    await audit(c, 'legal.update', null);
    return c.body(null, 204);
  });

  app.get('/legal/documents', async (c) => {
    const denied = allow(c, 'design');
    if (denied) return denied;
    const store = deps.legalDocuments;
    if (!store) return apiError(c, 'not_found', 'Documents légaux indisponibles');
    const current = await store.current(tenantId(c));
    const legacy = await deps.admin.getLegalText(tenantId(c));
    const documents: AdminLegalDocuments['documents'] = [];
    for (const kind of LEGAL_DOCUMENT_KINDS) {
      const doc = current[kind];
      const history = await store.history(tenantId(c), kind, 10);
      documents.push({
        kind,
        // Conditions générales saisies avant le lot 27 : reprises comme texte à publier.
        current: doc
          ? {
              version: doc.version,
              publishedAt: doc.publishedAt,
              publishedBy: doc.publishedBy,
              body: doc.body,
            }
          : null,
        defaultVersion: DEFAULT_DOCUMENT_VERSIONS[kind],
        history: history.map((h) => ({
          version: h.version,
          publishedAt: h.publishedAt,
          publishedBy: h.publishedBy,
        })),
      });
    }
    const body: AdminLegalDocuments = {
      documents,
      legacyTerms: current.terms ? null : legacy,
    };
    c.header('Cache-Control', 'no-store');
    return c.json(body);
  });

  app.put('/legal/documents/:kind', async (c) => {
    const denied = allow(c, 'design');
    if (denied) return denied;
    const kind = legalDocumentKindSchema.safeParse(c.req.param('kind'));
    if (!kind.success) return apiError(c, 'not_found', 'Document inconnu');
    const input = await body(c, legalDocumentPublishSchema);
    if (!input)
      return apiError(c, 'invalid_request', 'Texte invalide (100 000 caractères au plus)');
    const result = await publishLegal(c, kind.data, input.body);
    if (!result) return apiError(c, 'not_found', 'Documents légaux indisponibles');
    return c.json(
      {
        kind: result.doc.kind,
        version: result.doc.version,
        publishedAt: result.doc.publishedAt,
        published: result.published,
      },
      result.published ? 201 : 200,
    );
  });

  // ——— Réglages de commande ———
  app.get('/restaurants/:id/settings', async (c) => {
    const denied = allow(c, 'restaurants.settings');
    if (denied) return denied;
    const restaurant = await restaurantFor(c, c.req.param('id'));
    const settings = restaurant ? await deps.admin.getSettings(tenantId(c), restaurant.id) : null;
    return settings ? c.json(settings) : apiError(c, 'not_found', 'Restaurant inconnu');
  });

  app.put('/restaurants/:id/settings', async (c) => {
    const denied = allow(c, 'restaurants.settings');
    if (denied) return denied;
    const input = await body(c, settingsSchema);
    if (!input) return apiError(c, 'invalid_request', 'Réglages invalides');
    const restaurant = await restaurantFor(c, c.req.param('id'));
    if (!restaurant) return apiError(c, 'not_found', 'Restaurant inconnu');
    await deps.admin.saveSettings(tenantId(c), restaurant.id, input);
    await audit(c, 'settings.update', restaurant.id);
    return c.body(null, 204);
  });

  // ——— Carte (lecture seule, réglages locaux) ———
  app.get('/restaurants/:id/menu', async (c) => {
    const denied = allow(c, 'menu.pause');
    if (denied) return denied;
    const restaurant = await restaurantFor(c, c.req.param('id'));
    if (!restaurant) return apiError(c, 'not_found', 'Restaurant inconnu');
    try {
      const cached = await deps.menus.get({
        restaurantId: restaurant.id,
        splash360RestaurantId: restaurant.splash360Id,
        live: restaurant.splash360Live,
      });
      const overrides = await deps.admin.listMenuOverrides(tenantId(c), restaurant.id);
      // Aperçu complet (rien de masqué) dans l'ordre réglé (lot 27) ; les réglages sont renvoyés à
      // part. Prix à emporter (le prix de livraison s'applique à la commande en livraison).
      const dto = toMenuDto(
        menuForMode(cached.menu, 'pickup'),
        restaurant.id,
        cached.fetchedAt,
        cached.stale,
        overrides.map((o) => ({ ...o, hidden: false })),
      );
      const full = deps.menuPhotos ? await deps.menuPhotos.rewrite(tenantId(c), dto) : dto;
      const body: AdminMenu = {
        ...full,
        overrides,
        warnings: cached.menu.products.flatMap((p) => [
          ...(p.imageUrl ? [] : [{ productId: p.id, name: p.name, issue: 'no_photo' as const }]),
          ...(p.priceCents > 0
            ? []
            : [{ productId: p.id, name: p.name, issue: 'no_price' as const }]),
        ]),
      };
      return c.json(body);
    } catch (error) {
      if (error instanceof MenuUnavailableError)
        return apiError(c, 'menu_unavailable', 'Carte indisponible');
      throw error;
    }
  });

  app.post('/restaurants/:id/menu/refresh', async (c) => {
    const denied = allow(c, 'menu.manage');
    if (denied) return denied;
    const restaurant = await restaurantFor(c, c.req.param('id'));
    if (!restaurant) return apiError(c, 'not_found', 'Restaurant inconnu');
    deps.menus.invalidate(restaurant.id);
    return c.body(null, 204);
  });

  // Pause d'un produit (`menu.pause`) ; ordre et mise en avant sur l'accueil (`menu.manage`, lot 27).
  // `position` ou `featured` absents : valeurs enregistrées conservées.
  app.put('/restaurants/:id/menu/overrides', async (c) => {
    const denied = allow(c, 'menu.pause');
    if (denied) return denied;
    const input = await body(c, z.object({ overrides: z.array(menuOverrideSchema).max(500) }));
    const restaurant = await restaurantFor(c, c.req.param('id'));
    if (!input || !restaurant) return apiError(c, 'invalid_request', 'Réglages de carte invalides');
    if (!can(ctx(c).staff.role, 'menu.manage')) {
      const stored = await deps.admin.listMenuOverrides(tenantId(c), restaurant.id);
      const changesLayout = input.overrides.some((o) => {
        const known = stored.find((x) => x.kind === o.kind && x.itemId === o.itemId);
        return (
          (o.position !== undefined && o.position !== (known?.position ?? null)) ||
          (o.featured !== undefined && o.featured !== (known?.featured ?? false))
        );
      });
      if (changesLayout)
        return apiError(c, 'forbidden', 'Ordre et mise en avant : droits insuffisants');
    }
    for (const o of input.overrides)
      await deps.admin.setMenuOverride(tenantId(c), restaurant.id, o);
    await audit(c, 'menu.overrides', restaurant.id, { count: input.overrides.length });
    return c.body(null, 204);
  });

  // ——— Tableau de bord ———
  app.get('/dashboard', async (c) => {
    const denied = allow(c, 'dashboard');
    if (denied) return denied;
    const q = z
      .object({ from: z.iso.date(), to: z.iso.date(), restaurantId: z.uuid().optional() })
      .safeParse({
        from: c.req.query('from'),
        to: c.req.query('to'),
        restaurantId: c.req.query('restaurantId'),
      });
    if (!q.success) return apiError(c, 'invalid_request', 'Période invalide');
    const to = new Date(`${q.data.to}T00:00:00Z`);
    to.setUTCDate(to.getUTCDate() + 1);
    const raw = await deps.admin.dashboard(
      tenantId(c),
      new Date(`${q.data.from}T00:00:00Z`),
      to,
      q.data.restaurantId,
    );
    const stats: Dashboard = {
      ...raw,
      byMode: { ...raw.byMode },
      byDay: [...raw.byDay],
      byRestaurant: [...raw.byRestaurant],
    };
    return c.json(stats);
  });

  // ——— Clients finaux (RGPD) ———
  app.get('/customers', async (c) => {
    const denied = allow(c, 'customers');
    if (denied) return denied;
    const search = c.req.query('q')?.trim().slice(0, 100) || null;
    return c.json({ customers: await deps.admin.listCustomers(tenantId(c), search, 200) });
  });

  app.get('/customers/export', async (c) => {
    const denied = allow(c, 'customers');
    if (denied) return denied;
    const rows = await deps.admin.listCustomers(tenantId(c), null, 100_000);
    const esc = (v: string | number | boolean | null) => {
      const s = v === null ? '' : String(v);
      // Neutralise les formules à l'ouverture dans un tableur.
      // Injection de formule : =, +, -, @, mais aussi tabulation et retour chariot en tête (audit).
      const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
      return /[";\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
    };
    const csv = [
      'nom;email;telephone;consentement_marketing;commandes;montant_total_euros;derniere_commande',
      ...rows.map((r) =>
        [
          r.name,
          r.email,
          r.phone,
          r.marketingConsent ? 'oui' : 'non',
          r.orders,
          (r.spentCents / 100).toFixed(2).replace('.', ','),
          r.lastOrderAt,
        ]
          .map(esc)
          .join(';'),
      ),
    ].join('\n');
    await audit(c, 'customers.export', null, { count: rows.length });
    c.header('Content-Type', 'text/csv; charset=utf-8');
    c.header('Content-Disposition', 'attachment; filename="clients.csv"');
    return c.body(`\uFEFF${csv}`);
  });

  app.delete('/customers/:id', async (c) => {
    const denied = allow(c, 'customers');
    if (denied) return denied;
    if (!(await deps.admin.anonymizeCustomer(tenantId(c), c.req.param('id'))))
      return apiError(c, 'not_found', 'Client inconnu');
    await audit(c, 'customer.delete', c.req.param('id'));
    return c.body(null, 204);
  });

  // ——— Codes promo (lot 11, ADR 0015) ———
  app.get('/promos', async (c) => {
    const denied = allow(c, 'promos');
    if (denied) return denied;
    if (!deps.promos) return apiError(c, 'not_found', 'Codes promo indisponibles');
    const promos: AdminPromoDto[] = (await deps.promos.listPromos(tenantId(c))).map((p) => ({
      id: p.id,
      code: p.code,
      kind: p.kind,
      value: p.value,
      minSubtotalCents: p.minSubtotalCents,
      startsAt: p.startsAt?.toISOString() ?? null,
      endsAt: p.endsAt?.toISOString() ?? null,
      maxUses: p.maxUses,
      active: p.active,
      uses: p.uses,
      createdAt: p.createdAt,
    }));
    return c.json({ promos });
  });

  app.post('/promos', async (c) => {
    const denied = allow(c, 'promos');
    if (denied) return denied;
    if (!deps.promos) return apiError(c, 'not_found', 'Codes promo indisponibles');
    const input = await body(c, promoInputSchema);
    const code = input ? normalizePromoCode(input.code) : null;
    if (!input || !code) return apiError(c, 'invalid_request', 'Code promo invalide');
    const promo = {
      code,
      kind: input.kind,
      value: input.value,
      minSubtotalCents: input.minSubtotalCents,
      startsAt: input.startsAt ? new Date(input.startsAt) : null,
      endsAt: input.endsAt ? new Date(input.endsAt) : null,
      maxUses: input.maxUses,
      active: true,
    };
    const problem = validatePromoDefinition(promo);
    if (problem) return apiError(c, 'invalid_request', `Code promo invalide (${problem})`);
    const created = await deps.promos.createPromo(tenantId(c), promo);
    if (created === 'conflict') return apiError(c, 'conflict', 'Ce code existe déjà');
    await audit(c, 'promo.create', code, { kind: promo.kind, value: promo.value });
    return c.json(created, 201);
  });

  app.patch('/promos/:id', async (c) => {
    const denied = allow(c, 'promos');
    if (denied) return denied;
    if (!deps.promos) return apiError(c, 'not_found', 'Codes promo indisponibles');
    const input = await body(c, z.object({ active: z.boolean() }));
    if (!input) return apiError(c, 'invalid_request', 'Modification invalide');
    if (!(await deps.promos.setPromoActive(tenantId(c), c.req.param('id'), input.active)))
      return apiError(c, 'not_found', 'Code promo inconnu');
    await audit(c, input.active ? 'promo.enable' : 'promo.disable', c.req.param('id'));
    return c.body(null, 204);
  });

  // Modification d'un code (lot 27, ADR 0033) : remise figée dès qu'il a servi.
  app.put('/promos/:id', async (c) => {
    const denied = allow(c, 'promos');
    if (denied) return denied;
    if (!deps.promos) return apiError(c, 'not_found', 'Codes promo indisponibles');
    const input = await body(c, promoUpdateSchema);
    if (!input) return apiError(c, 'invalid_request', 'Code promo invalide');
    const id = c.req.param('id');
    const current = (await deps.promos.listPromos(tenantId(c))).find((p) => p.id === id);
    if (!current) return apiError(c, 'not_found', 'Code promo inconnu');
    const next = {
      code: current.code,
      kind: input.kind,
      value: input.value,
      minSubtotalCents: input.minSubtotalCents,
      startsAt: input.startsAt ? new Date(input.startsAt) : null,
      endsAt: input.endsAt ? new Date(input.endsAt) : null,
      maxUses: input.maxUses,
      active: current.active,
    };
    const problem = promoEditProblem(current, next);
    if (problem === 'used_value')
      return apiError(c, 'conflict', 'Code déjà utilisé : la remise ne se modifie plus');
    if (problem === 'max_uses_below_uses')
      return apiError(
        c,
        'conflict',
        'Le plafond ne peut pas passer sous les utilisations déjà faites',
      );
    if (problem) return apiError(c, 'invalid_request', `Code promo invalide (${problem})`);
    const { code: _code, active: _active, ...fields } = next;
    const result = await deps.promos.updatePromo(tenantId(c), id, fields);
    if (result === 'not_found') return apiError(c, 'not_found', 'Code promo inconnu');
    if (result === 'used')
      return apiError(c, 'conflict', 'Code utilisé entre-temps : la remise ne se modifie plus');
    await audit(c, 'promo.update', current.code, {
      kind: next.kind,
      value: next.value,
      minSubtotalCents: next.minSubtotalCents,
      startsAt: input.startsAt,
      endsAt: input.endsAt,
      maxUses: next.maxUses,
    });
    return c.body(null, 204);
  });

  // Suppression : seulement un code jamais utilisé (sinon on le désactive).
  app.delete('/promos/:id', async (c) => {
    const denied = allow(c, 'promos');
    if (denied) return denied;
    if (!deps.promos) return apiError(c, 'not_found', 'Codes promo indisponibles');
    const id = c.req.param('id');
    const current = (await deps.promos.listPromos(tenantId(c))).find((p) => p.id === id);
    if (!current) return apiError(c, 'not_found', 'Code promo inconnu');
    if (!canDeletePromo(current.uses))
      return apiError(c, 'conflict', 'Code déjà utilisé : désactivez-le plutôt');
    const result = await deps.promos.deletePromo(tenantId(c), id);
    if (result === 'not_found') return apiError(c, 'not_found', 'Code promo inconnu');
    if (result === 'used')
      return apiError(c, 'conflict', 'Code déjà utilisé : désactivez-le plutôt');
    await audit(c, 'promo.delete', current.code);
    return c.body(null, 204);
  });

  // ——— Équipe et journal ———
  app.get(
    '/staff',
    async (c) => allow(c, 'team') ?? c.json({ staff: await deps.admin.listStaff(tenantId(c)) }),
  );

  app.post('/staff', async (c) => {
    const denied = allow(c, 'team');
    if (denied) return denied;
    const input = await body(c, inviteSchema);
    if (!input) return apiError(c, 'invalid_request', 'Invitation invalide');
    if (!canAssignRole(ctx(c).staff.role, input.role))
      return apiError(c, 'forbidden', 'Droits insuffisants');
    if (input.restaurantId && !(await deps.restaurants.findById(tenantId(c), input.restaurantId))) {
      return apiError(c, 'not_found', 'Restaurant inconnu');
    }
    try {
      const staff = await deps.admin.inviteStaff({ ...input, tenantId: tenantId(c) });
      await audit(c, 'staff.invite', staff.email, { role: staff.role });
      const invitationSent = await sendInvite(c, tenantId(c), staff.email);
      return c.json({ ...staff, invitationSent }, 201);
    } catch {
      return apiError(c, 'conflict', 'Ce compte existe déjà');
    }
  });

  app.post('/staff/:id/invite', async (c) => {
    const denied = allow(c, 'team');
    if (denied) return denied;
    const member = (await deps.admin.listStaff(tenantId(c))).find(
      (s) => s.id === c.req.param('id'),
    );
    if (!member) return apiError(c, 'not_found', 'Compte inconnu');
    return c.json({ invitationSent: await sendInvite(c, tenantId(c), member.email) });
  });

  app.patch('/staff/:id', async (c) => {
    const denied = allow(c, 'team');
    if (denied) return denied;
    const input = await body(c, staffUpdateSchema);
    if (!input) return apiError(c, 'invalid_request', 'Modification invalide');
    const id = c.req.param('id');
    if (id === ctx(c).staff.id)
      return apiError(c, 'conflict', 'Vous ne pouvez pas modifier votre propre compte');
    const member = (await deps.admin.listStaff(tenantId(c))).find((m) => m.id === id);
    if (!member) return apiError(c, 'not_found', 'Compte inconnu');
    if (input.role !== undefined) {
      if (!canAssignRole(ctx(c).staff.role, input.role))
        return apiError(c, 'forbidden', 'Droits insuffisants');
      // Propriétaire : toute l'enseigne. Gérant : restaurant facultatif. Équipier : obligatoire.
      const restaurantId = input.role === 'tenant_admin' ? null : (input.restaurantId ?? null);
      if (roleNeedsRestaurant(input.role) && !restaurantId)
        return apiError(c, 'invalid_request', 'Un équipier est rattaché à un restaurant');
      if (restaurantId && !(await deps.restaurants.findById(tenantId(c), restaurantId)))
        return apiError(c, 'not_found', 'Restaurant inconnu');
      await deps.admin.updateStaffRole(tenantId(c), id, input.role, restaurantId);
      await audit(c, 'staff.role', member.email, { from: member.role, to: input.role });
    }
    if (input.disabled !== undefined) {
      await deps.admin.setStaffDisabled(tenantId(c), id, input.disabled);
      await audit(c, input.disabled ? 'staff.disable' : 'staff.enable', id);
    }
    return c.body(null, 204);
  });

  app.delete('/staff/:id', async (c) => {
    const denied = allow(c, 'team');
    if (denied) return denied;
    if (c.req.param('id') === ctx(c).staff.id)
      return apiError(c, 'conflict', 'Vous ne pouvez pas supprimer votre propre compte');
    if (!(await deps.admin.deleteStaff(tenantId(c), c.req.param('id'))))
      return apiError(c, 'not_found', 'Compte inconnu');
    await audit(c, 'staff.delete', c.req.param('id'));
    return c.body(null, 204);
  });

  // ——— Club fidélité (lot 9) : la fidélité reste chez Splash360, via LoyaltyProvider ———
  async function club(c: C) {
    const tenant = ctx(c).tenant;
    if (!deps.loyalty || !tenant) return null;
    const ref = { id: tenant.id, splash360Id: tenant.splash360Id };
    const program = await deps.loyalty.getProgram(ref);
    return program ? { provider: deps.loyalty, ref, program } : null;
  }

  // ——— Ambassadeur (lots 15 et 17, ADR 0019 et 0022) ———
  app.get('/ambassador', async (c) => {
    const denied = allow(c, 'loyalty');
    if (denied) return denied;
    if (!deps.ambassador) return apiError(c, 'not_found', 'Fonction indisponible');
    const s = await deps.ambassador.getSettings(tenantId(c));
    const body: AmbassadorSettingsDto = s;
    return c.json(body);
  });

  app.put('/ambassador', async (c) => {
    const denied = allow(c, 'loyalty');
    if (denied) return denied;
    if (!deps.ambassador) return apiError(c, 'not_found', 'Fonction indisponible');
    const parsed = ambassadorSettingsSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success)
      return apiError(c, 'invalid_request', parsed.error.issues[0]?.message ?? 'Réglage invalide');
    // Délais et catégorie absents : valeurs actuelles conservées.
    const current = await deps.ambassador.getSettings(tenantId(c));
    const next = {
      enabled: parsed.data.enabled,
      instagramHandle: parsed.data.instagramHandle,
      bonusPoints: parsed.data.bonusPoints,
      checkAfterHours: parsed.data.checkAfterHours ?? current.checkAfterHours,
      creditAfterHours: parsed.data.creditAfterHours ?? current.creditAfterHours,
      photoCategory: parsed.data.photoCategory ?? current.photoCategory,
    };
    if (next.checkAfterHours > next.creditAfterHours)
      return apiError(
        c,
        'invalid_request',
        'Le contrôle doit avoir lieu avant le crédit des points',
      );
    await deps.ambassador.saveSettings(tenantId(c), next);
    await audit(c, 'ambassador.settings', null, {
      enabled: next.enabled,
      bonusPoints: next.bonusPoints,
      checkAfterHours: next.checkAfterHours,
      creditAfterHours: next.creditAfterHours,
    });
    return c.body(null, 204);
  });

  app.get('/ambassador/entries', async (c) => {
    const denied = allow(c, 'loyalty');
    if (denied) return denied;
    if (!deps.ambassador) return apiError(c, 'not_found', 'Fonction indisponible');
    const entries = await deps.ambassador.listEntries(tenantId(c), 200);
    const events = await deps.ambassador.events(
      tenantId(c),
      entries.map((e) => e.id),
    );
    return c.json({ entries: entries.map((e) => toAdminEntryDto(e, events)) });
  });

  /** Participation de l'enseigne après une action, avec son historique à jour. */
  async function entryView(c: C, id: string) {
    const store = deps.ambassador;
    const entry = store ? await store.getEntry(tenantId(c), id) : null;
    if (!store || !entry) return apiError(c, 'not_found', 'Participation inconnue');
    return c.json(toAdminEntryDto(entry, await store.events(tenantId(c), [id])));
  }

  // « Mention reçue » : la story tague bien l'enseigne ; départ des délais de contrôle et de crédit.
  app.post('/ambassador/entries/:id/mention', async (c) => {
    const denied = allow(c, 'loyalty');
    if (denied) return denied;
    if (!deps.ambassador) return apiError(c, 'not_found', 'Fonction indisponible');
    const id = c.req.param('id');
    const done = await markMentionReceived(
      deps.ambassador,
      tenantId(c),
      id,
      deps.now?.() ?? new Date(),
      ctx(c).staff.email,
    );
    if (!done) return apiError(c, 'conflict', 'Mention déjà reçue, ou participation déjà décidée');
    await audit(c, 'ambassador.mention', id);
    return entryView(c, id);
  });

  // « Refuser » : possible tant que les points ne sont pas crédités.
  app.post('/ambassador/entries/:id/reject', async (c) => {
    const denied = allow(c, 'loyalty');
    if (denied) return denied;
    if (!deps.ambassador) return apiError(c, 'not_found', 'Fonction indisponible');
    const input = await body(c, z.object({ reason: z.string().trim().max(200).optional() }));
    const id = c.req.param('id');
    const done = await rejectAmbassadorEntry(
      deps.ambassador,
      tenantId(c),
      id,
      deps.now?.() ?? new Date(),
      ctx(c).staff.email,
      input?.reason || undefined,
    );
    if (!done) return apiError(c, 'conflict', 'Participation déjà décidée');
    await audit(c, 'ambassador.reject', id);
    return entryView(c, id);
  });

  // « Valider maintenant » : crédit immédiat, réservé au propriétaire et à Splash360.
  app.post('/ambassador/entries/:id/validate', async (c) => {
    const denied = allow(c, 'loyalty.validate');
    if (denied) return denied;
    const tenant = ctx(c).tenant;
    if (!deps.ambassador || !deps.loyalty || !tenant)
      return apiError(c, 'not_found', 'Fonction indisponible');
    const id = c.req.param('id');
    const result = await confirmAmbassadorEntry(
      { ambassador: deps.ambassador, loyalty: deps.loyalty },
      { id: tenant.id, splash360Id: tenant.splash360Id },
      id,
      deps.now?.() ?? new Date(),
      ctx(c).staff.email,
    );
    if (!result.ok && result.error === 'not_pending')
      return apiError(c, 'conflict', 'Participation déjà décidée');
    await audit(c, 'ambassador.validate', id, { credited: result.ok });
    return entryView(c, id);
  });

  app.get('/loyalty/members', async (c) => {
    const denied = allow(c, 'loyalty');
    if (denied) return denied;
    const cl = await club(c);
    if (!cl) return apiError(c, 'not_found', 'Pas de club fidélité');
    const search = c.req.query('q')?.trim().slice(0, 100) || null;
    const list = await cl.provider.listMembers(cl.ref, search, 200);
    // Consentements (ADR 0032) : seulement pour les rôles qui voient le fichier clients.
    const consents =
      deps.memberConsents && can(ctx(c).staff.role, 'customers')
        ? await deps.memberConsents.currentForMembers(
            tenantId(c),
            list.map((m) => m.id),
          )
        : null;
    const members: ClubMemberDto[] = list.map((m) => {
      const state = consents ? consentState(consents.get(m.id) ?? []) : null;
      return {
        id: m.id,
        name: m.name,
        email: m.email,
        phone: m.phone,
        points: m.points,
        cardCode: m.cardCode,
        createdAt: m.createdAt,
        consents: state
          ? {
              marketingSms: state.marketingSms,
              marketingEmail: state.marketingEmail,
              termsAcceptedAt: state.termsAcceptedAt,
            }
          : null,
      };
    });
    return c.json({ members });
  });

  // ——— Paliers par catégories (lot 16, ADR 0021) ———
  app.get('/loyalty/rewards', async (c) => {
    const denied = allow(c, 'loyalty');
    if (denied) return denied;
    const cl = await club(c);
    if (!cl) return apiError(c, 'not_found', 'Pas de club fidélité');
    const program = await cl.provider.getProgram(cl.ref);
    return c.json({
      rewards: (program?.rewards ?? []).map((r) => ({
        id: r.id,
        name: r.name,
        costPoints: r.costPoints,
        productIds: [...r.productIds],
        categoryIds: [...(r.categoryIds ?? [])],
      })),
    });
  });

  app.put('/loyalty/rewards', async (c) => {
    const denied = allow(c, 'loyalty');
    if (denied) return denied;
    const input = await body(c, rewardCategoriesSchema);
    if (!input) return apiError(c, 'invalid_request', 'Réglage des paliers invalide');
    const cl = await club(c);
    if (!cl) return apiError(c, 'not_found', 'Pas de club fidélité');
    const program = await cl.provider.getProgram(cl.ref);
    const known = new Set((program?.rewards ?? []).map((r) => r.id));
    if (input.rewards.some((r) => !known.has(r.id)))
      return apiError(c, 'invalid_request', 'Palier inconnu');
    for (const r of input.rewards)
      await deps.admin.setRewardCategories(tenantId(c), r.id, [...new Set(r.categoryIds)]);
    await audit(c, 'loyalty.rewards', null, {
      rewards: input.rewards.map((r) => ({ id: r.id, categories: r.categoryIds.length })),
    });
    return c.body(null, 204);
  });

  app.post('/loyalty/members/:id/adjust', async (c) => {
    const denied = allow(c, 'loyalty');
    if (denied) return denied;
    const input = await body(c, pointsAdjustSchema);
    if (!input) return apiError(c, 'invalid_request', 'Correction invalide');
    const cl = await club(c);
    if (!cl) return apiError(c, 'not_found', 'Pas de club fidélité');
    const result = await cl.provider.adjustPoints(
      cl.ref,
      c.req.param('id'),
      input.delta,
      input.reason,
    );
    if (!result.ok) {
      switch (result.error) {
        case 'unknown_member':
          return apiError(c, 'not_found', 'Membre inconnu');
        case 'insufficient_points':
          return apiError(c, 'conflict', 'Le solde ne peut pas devenir négatif');
        case 'unsupported':
          return apiError(
            c,
            'invalid_request',
            'Retrait de points non pris en charge par YouFID : seul un ajout est possible',
          );
        case 'daily_limit':
          return apiError(
            c,
            'conflict',
            'YouFID refuse : nombre de passages du jour atteint pour ce client. Réessayez demain.',
          );
        case 'balance_cap':
          return apiError(
            c,
            'conflict',
            'YouFID refuse : plafond de solde atteint pour ce client. Aucun point crédité.',
          );
        case 'already_processed':
          return apiError(c, 'conflict', 'Opération déjà en cours pour ce client');
        case 'provider_error':
          return apiError(
            c,
            'loyalty_unavailable',
            'YouFID n’a pas confirmé l’opération : vérifiez les opérations à contrôler',
          );
      }
    }
    await audit(c, 'loyalty.adjust', c.req.param('id'), {
      delta: input.delta,
      reason: input.reason,
    });
    return c.json({ points: result.member.points });
  });

  // ——— Fidélité YouFID (lot 21, ADR 0026) : réglages et opérations à vérifier ———
  app.get('/loyalty/settings', async (c) => {
    const denied = allow(c, 'loyalty');
    if (denied) return denied;
    const cl = await club(c);
    if (!cl || !deps.loyaltyLedger) return apiError(c, 'not_found', 'Pas de club fidélité');
    const program = await cl.provider.getProgram(cl.ref);
    const settings = await deps.loyaltyLedger.getProgramSettings(tenantId(c));
    const body: LoyaltySettingsResponse = {
      ...settings,
      source: program?.source === 'youfid' ? 'youfid' : 'demo',
    };
    return c.json(body);
  });

  app.put('/loyalty/settings', async (c) => {
    const denied = allow(c, 'loyalty');
    if (denied) return denied;
    const input = await body(c, loyaltySettingsSchema);
    if (!input) return apiError(c, 'invalid_request', 'Réglages invalides');
    if (!deps.loyaltyLedger) return apiError(c, 'not_found', 'Pas de club fidélité');
    await deps.loyaltyLedger.saveProgramSettings(tenantId(c), input);
    await audit(c, 'loyalty.settings', null, { ...input });
    return c.body(null, 204);
  });

  app.get('/loyalty/operations', async (c) => {
    const denied = allow(c, 'loyalty');
    if (denied) return denied;
    if (!deps.loyaltyLedger) return c.json({ operations: [] });
    const ops = await deps.loyaltyLedger.operationsToReview(tenantId(c), 100);
    const operations: LoyaltyOperationDto[] = ops.map((o) => ({
      id: o.id,
      kind: o.kind,
      memberId: o.memberId,
      orderId: o.orderId,
      points: o.points,
      label: o.label,
      status: o.status,
      error: o.error,
      attempts: o.attempts,
      createdAt: o.createdAt,
      updatedAt: o.updatedAt,
    }));
    c.header('Cache-Control', 'no-store');
    return c.json({ operations });
  });

  // « Vérifiée » : l'équipe a contrôlé le solde chez YouFID (et corrigé à la main si besoin).
  app.post('/loyalty/operations/:id/resolve', async (c) => {
    const denied = allow(c, 'loyalty');
    if (denied) return denied;
    if (!deps.loyaltyLedger) return apiError(c, 'not_found', 'Opération inconnue');
    const id = c.req.param('id');
    if (!(await deps.loyaltyLedger.resolveOperation(tenantId(c), id)))
      return apiError(c, 'not_found', 'Opération inconnue ou déjà vérifiée');
    await audit(c, 'loyalty.operation.resolve', id);
    return c.body(null, 204);
  });

  app.delete('/loyalty/members/:id', async (c) => {
    const denied = allow(c, 'loyalty');
    if (denied) return denied;
    const cl = await club(c);
    if (!cl) return apiError(c, 'not_found', 'Pas de club fidélité');
    // Même effacement que « Supprimer mon compte » dans l'application (ADR 0028).
    const { staff } = ctx(c);
    const erasure = await eraseLoyaltyMember(
      { ...deps, loyalty: cl.provider, audit: (e) => deps.admin.audit(e) },
      cl.ref,
      cl.program,
      c.req.param('id'),
      staff,
    );
    if (!erasure.erased) return apiError(c, 'not_found', 'Membre inconnu');
    return c.body(null, 204);
  });

  // ——— Bons plans à proximité (lot 22, ADR 0027) : règles et statistiques ———
  app.get('/proximity', async (c) => {
    const denied = allow(c, 'proximity');
    if (denied) return denied;
    if (!deps.proximity) return apiError(c, 'not_found', 'Fonction indisponible');
    const [settings, stats] = await Promise.all([
      deps.proximity.getSettings(tenantId(c)),
      deps.proximity.stats(tenantId(c), deps.now?.() ?? new Date()),
    ]);
    const body: AdminProximityDto = { settings, stats };
    c.header('Cache-Control', 'no-store');
    return c.json(body);
  });

  app.put('/proximity/settings', async (c) => {
    const denied = allow(c, 'proximity');
    if (denied) return denied;
    if (!deps.proximity) return apiError(c, 'not_found', 'Fonction indisponible');
    const parsed = proximitySettingsSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success)
      return apiError(c, 'invalid_request', parsed.error.issues[0]?.message ?? 'Règles invalides');
    await deps.proximity.saveSettings(tenantId(c), parsed.data);
    await audit(c, 'proximity.settings', null, {
      enabled: parsed.data.enabled,
      radiusMeters: parsed.data.radiusMeters,
      target: parsed.data.target,
    });
    return c.body(null, 204);
  });

  app.get(
    '/audit',
    async (c) =>
      allow(c, 'audit') ?? c.json({ entries: await deps.admin.listAudit(tenantId(c), 200) }),
  );

  return app;
}
