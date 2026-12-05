import { createDemoLoyaltyProvider } from '@splash360/api-loyalty';
import { randomBytes, randomUUID } from 'node:crypto';
import { serve } from '@hono/node-server';
import * as Sentry from '@sentry/node';
import {
  createDemoMenuProvider,
  createMenuCache,
  createRoutingMenuProvider,
  createSplash360Client,
  createSplash360MenuProvider,
  parseWebhookSecrets,
  splash360CredentialsFrom,
} from '@splash360/api-menu';
import {
  createPostgresAdminStore,
  createPostgresAmbassadorStore,
  createPostgresPosSalesStore,
  createPostgresPromoStore,
  createPostgresDemoLoyaltyStore,
  createPostgresOperationsStore,
  createPostgresOrderingStore,
  createPostgresOrderReader,
  createPostgresPaymentStore,
  createPostgresStripeCustomerStore,
  createPostgresPosTicketStore,
  createPostgresRestaurantStore,
  createPostgresTenantStore,
  createPostgresYoufidStore,
  createSql,
  createPostgresSplash360Gate,
  createPostgresOtpStore,
  createPostgresMemberConsentStore,
  createPostgresLegalDocumentStore,
  createPostgresMemberSessionStore,
  createPostgresProximityStore,
  createPostgresSplash360WebhookStore,
  createPostgresMenuPhotoMirrorStore,
} from '@splash360/db';
import { createSupabaseVerifier } from './admin/auth';
import { createSupabaseAssetStorage } from './admin/logo';
import { createSupabaseInviter } from './admin/invite';
import { createApp } from './app';
import { createMenuPhotos } from './menu-photos/mirror';
import { MENU_PHOTO_BUCKET, menuPhotoMirrorEnabled } from './menu-photos/photo-url';
import { loadEnv } from './env';
import { jsonLog } from './http/logging';
import { createOtpDeps, createSmsSender } from './loyalty/otp';
import { configureLoyalty } from './loyalty/youfid';
import { createClaudePhotoAnalyzer } from './loyalty/photo-check';
import { createClaudeTicketReader } from './loyalty/ticket-read';
import { createBanGeoProvider, createDemoGeoProvider } from './geo';
import { createNotificationSender } from './notifications/sender';
import { createStripeCardGateway } from './payments/cards';
import { createStripeGateway } from './payments/gateway';
import { createDemoPosGateway, createRoutingPosGateway } from './pos/gateway';
import { createSplash360PosGateway, splash360Probe, splash360SalesSource } from './pos/splash360';
import { expireUnpaidOrders } from './payments/service';

const env = loadEnv();
if (env.SENTRY_DSN) Sentry.init({ dsn: env.SENTRY_DSN, environment: env.SENTRY_ENVIRONMENT });
const sql = createSql(env.DATABASE_URL);
const origins = env.CORS_ORIGINS === '*' ? '*' : env.CORS_ORIGINS.split(',').map((o) => o.trim());

// Splash360 (ADR 0018) : carte et caisse réelles pour les restaurants branchés, si les
// identifiants sont posés ; démonstration sinon.
const splash360 = splash360CredentialsFrom((name) => process.env[name]);
// Appels séquentiels par identifiant client, aussi entre instances (ADR 0024).
const splash360Client = splash360
  ? createSplash360Client({ ...splash360, gate: createPostgresSplash360Gate(() => sql) })
  : null;
if (!splash360Client)
  jsonLog('warn', 'Identifiants Splash360 absents : carte et caisse de démonstration');
const menus = createMenuCache(
  createRoutingMenuProvider({
    demo: createDemoMenuProvider(),
    live:
      splash360Client && splash360
        ? createSplash360MenuProvider(splash360Client, splash360.baseUrl)
        : null,
  }),
  {
    ttlMs: env.MENU_CACHE_TTL_SECONDS * 1000,
    maxStaleMs: env.MENU_MAX_STALE_MINUTES * 60_000,
  },
);

const gateway =
  env.STRIPE_SECRET_KEY && env.STRIPE_PUBLISHABLE_KEY && env.STRIPE_WEBHOOK_SECRET
    ? createStripeGateway({
        secretKey: env.STRIPE_SECRET_KEY,
        publishableKey: env.STRIPE_PUBLISHABLE_KEY,
        webhookSecret: env.STRIPE_WEBHOOK_SECRET,
      })
    : null;
// Cartes enregistrées (lot 18, ADR 0023) : seulement si le paiement en ligne est configuré.
const cardGateway =
  gateway && env.STRIPE_SECRET_KEY && env.STRIPE_PUBLISHABLE_KEY
    ? createStripeCardGateway({
        secretKey: env.STRIPE_SECRET_KEY,
        publishableKey: env.STRIPE_PUBLISHABLE_KEY,
      })
    : undefined;
if (!gateway) jsonLog('warn', 'Clés Stripe absentes : paiement en ligne désactivé');

const payments = createPostgresPaymentStore(sql);
const operations = createPostgresOperationsStore(sql);
const orders = createPostgresOrderReader(sql);
const restaurants = createPostgresRestaurantStore(sql);
const log = (m: string, d?: Record<string, unknown>) => jsonLog('warn', m, d);
const pos = createRoutingPosGateway({
  demo: createDemoPosGateway({ log: (m) => jsonLog('info', m) }),
  live: splash360Client
    ? createSplash360PosGateway(splash360Client, { feeVatRate: env.SPLASH360_FEE_VAT_RATE })
    : null,
});

const notifier = createNotificationSender({
  expoAccessToken: env.EXPO_ACCESS_TOKEN,
  brevo:
    env.BREVO_API_KEY && env.EMAIL_SENDER
      ? {
          apiKey: env.BREVO_API_KEY,
          senderEmail: env.EMAIL_SENDER,
          senderName: env.EMAIL_SENDER_NAME,
        }
      : undefined,
  log,
});

const tenants = createPostgresTenantStore(sql);
// Photos de la carte allégées (ADR 0034) : recette et production par défaut, MENU_PHOTO_MIRROR=0
// pour couper, =1 pour forcer en développement (URL du projet et clé de service requises).
const menuPhotos =
  env.SUPABASE_URL &&
  env.SUPABASE_SERVICE_ROLE_KEY &&
  menuPhotoMirrorEnabled({
    flag: env.MENU_PHOTO_MIRROR,
    appEnv: env.APP_ENV,
    supabaseUrl: env.SUPABASE_URL,
    serviceKey: env.SUPABASE_SERVICE_ROLE_KEY,
  })
    ? createMenuPhotos({
        store: createPostgresMenuPhotoMirrorStore(sql),
        storage: createSupabaseAssetStorage({
          url: env.SUPABASE_URL,
          serviceKey: env.SUPABASE_SERVICE_ROLE_KEY,
          bucket: MENU_PHOTO_BUCKET,
        }),
        supabaseUrl: env.SUPABASE_URL,
        log,
      })
    : null;
// Fidélité (lot 21) : YouFID pour les enseignes de YOUFID_ACCOUNTS, démonstration (ou rien) sinon.
const youfidStore = createPostgresYoufidStore(sql);
const { loyalty, youfid } = configureLoyalty({
  fallback:
    env.LOYALTY === 'demo'
      ? createDemoLoyaltyProvider(createPostgresDemoLoyaltyStore(sql), randomUUID)
      : null,
  accountsJson: env.YOUFID_ACCOUNTS,
  baseUrl: env.YOUFID_BASE_URL,
  deviceId: env.YOUFID_DEVICE_ID,
  environment: env.APP_ENV,
  store: youfidStore,
  tenants,
  random: randomUUID,
  log,
});

const app = createApp({
  // Webhooks Splash360 (lot 23) : secrets lus au démarrage (erreur explicite, sans la valeur).
  splash360Webhooks: createPostgresSplash360WebhookStore(sql),
  splash360WebhookKeys: parseWebhookSecrets(env.SPLASH360_WEBHOOK_SECRETS),
  tenants,
  restaurants,
  menus,
  ordering: createPostgresOrderingStore(sql),
  orders,
  payments,
  operations,
  pos,
  tickets: createPostgresPosTicketStore(sql),
  splash360:
    splash360Client && splash360 ? splash360Probe(splash360Client, splash360.baseUrl) : null,
  posTiming: {
    readyTimeoutMs: env.POS_READY_TIMEOUT_SECONDS * 1000,
    confirmTimeoutMs: env.POS_CONFIRM_TIMEOUT_SECONDS * 1000,
  },
  notifier,
  posWebhookSecret: env.POS_WEBHOOK_SECRET ?? null,
  admin: createPostgresAdminStore(sql),
  promos: createPostgresPromoStore(sql),
  ambassador: createPostgresAmbassadorStore(sql),
  // Achat vérifié (lot 20) : copie des ventes et export Splash360 (sans identifiants : à vérifier).
  posSales: createPostgresPosSalesStore(sql),
  salesSource: splash360Client ? splash360SalesSource(splash360Client) : null,
  // Lot 30 (ADR 0039) : reconnaissance sur le téléphone. L'IA ne sert plus qu'aux anciennes
  // routes, et seulement avec AMBASSADOR_AI_LEGACY=1 ; sinon photo « à vérifier », ticket tapé.
  ...(env.ANTHROPIC_API_KEY && env.AMBASSADOR_AI_LEGACY === '1'
    ? {
        photoAnalyzer: createClaudePhotoAnalyzer({
          apiKey: env.ANTHROPIC_API_KEY,
          ...(env.AMBASSADOR_PHOTO_MODEL ? { model: env.AMBASSADOR_PHOTO_MODEL } : {}),
          log,
        }),
        // Achat vérifié (lot 20) : même clé et même modèle que l'analyse de la photo.
        ticketReader: createClaudeTicketReader({
          apiKey: env.ANTHROPIC_API_KEY,
          ...(env.AMBASSADOR_PHOTO_MODEL ? { model: env.AMBASSADOR_PHOTO_MODEL } : {}),
          log,
        }),
      }
    : {}),
  verifier: createSupabaseVerifier({
    jwksUrl: env.SUPABASE_JWKS_URL,
    secret: env.SUPABASE_JWT_SECRET,
    issuer: env.SUPABASE_JWT_ISSUER,
  }),
  adminUrl: env.ADMIN_URL,
  inviter:
    env.SUPABASE_URL && env.SUPABASE_SERVICE_ROLE_KEY
      ? createSupabaseInviter({
          url: env.SUPABASE_URL,
          serviceKey: env.SUPABASE_SERVICE_ROLE_KEY,
          redirectTo: `${env.ADMIN_URL.replace(/\/+$/, '')}/mot-de-passe/`,
          log,
        })
      : null,
  assets:
    env.SUPABASE_URL && env.SUPABASE_SERVICE_ROLE_KEY
      ? createSupabaseAssetStorage({
          url: env.SUPABASE_URL,
          serviceKey: env.SUPABASE_SERVICE_ROLE_KEY,
        })
      : null,
  gateway,
  cardGateway,
  stripeCustomers: createPostgresStripeCustomerStore(sql),
  clientAppUrl: env.CLIENT_APP_URL,
  tokenSecret: env.ORDER_TOKEN_SECRET,
  youfid,
  ...(loyalty
    ? {
        loyalty,
        loyaltyLedger: youfidStore,
        memberSessions: createPostgresMemberSessionStore(sql),
        memberConsents: createPostgresMemberConsentStore(sql),
        legalDocuments: createPostgresLegalDocumentStore(sql),
        proximity: createPostgresProximityStore(sql),
        loyaltyDemoLogin: env.LOYALTY_DEMO_LOGIN === '1' && env.APP_ENV !== 'production',
        ...(env.LOYALTY_OTP === '1'
          ? {
              otp: createOtpDeps({
                store: createPostgresOtpStore(sql),
                sms: createSmsSender({ brevoApiKey: env.BREVO_API_KEY, log }),
                notifier,
                emailConfigured: Boolean(env.BREVO_API_KEY && env.EMAIL_SENDER),
                baseSecret: env.ORDER_TOKEN_SECRET,
                debugEcho: env.OTP_DEBUG_ECHO === '1',
                environment: env.APP_ENV,
                randomBytes: (n) => randomBytes(n),
                log,
              }),
            }
          : {}),
      }
    : {}),
  menuPhotos,
  geo:
    env.GEOCODER_URL === 'demo' ? createDemoGeoProvider() : createBanGeoProvider(env.GEOCODER_URL),
  corsOrigins: origins,
  log: true,
  trustProxy: env.TRUST_PROXY === '1',
  // Fly.io : adresse réelle du client, posée par le proxy de Fly.
  clientIpHeader: env.CLIENT_IP_HEADER,
  ready: () =>
    sql`select 1`.then(
      () => true,
      () => false,
    ),
  ...(env.SENTRY_DSN ? { reportError: (error: Error) => Sentry.captureException(error) } : {}),
});

const server = serve({ fetch: app.fetch, port: env.PORT }, (info) => {
  jsonLog('info', 'API Splash360 Commande démarrée', { port: info.port });
});

// Commandes non payées après 15 min : annulées, créneau libéré. Sûr avec plusieurs instances
// (une seule mise à jour atomique par commande).
const expiry = setInterval(() => {
  expireUnpaidOrders({ payments, gateway, log }, new Date())
    .then((n) => {
      if (n > 0) jsonLog('info', 'Commandes non payées annulées', { count: n });
    })
    .catch((error: unknown) =>
      jsonLog('error', 'Expiration des commandes en échec', { error: String(error) }),
    );
}, 60_000);

// Envois à la caisse en attente : attente de la caisse, nouveaux essais après échec.
const dispatcher = setInterval(() => {
  app
    .runDispatches()
    .catch((error: unknown) =>
      jsonLog('error', 'Envoi à la caisse en échec', { error: String(error) }),
    );
}, 15_000);

// Ambassadeur (lot 17) : contrôles de story et crédits de points échus.
const ambassador = setInterval(() => {
  app
    .runAmbassador()
    .then((r) => {
      const t = r.tickets;
      if (r.checked + r.credited + r.rejected + t.verified + t.unpaid + t.notFound + t.flagged > 0)
        jsonLog('info', 'Ambassadeur traité', { ...r });
    })
    .catch((error: unknown) =>
      jsonLog('error', 'Tâche ambassadeur en échec', { error: String(error) }),
    );
}, 60_000);

// Bons plans à proximité (lot 22) : événements de plus de 90 jours effacés, toutes les heures.
const proximityPurge = setInterval(() => {
  app
    .runProximityPurge()
    .then((n) => {
      if (n > 0) jsonLog('info', 'Événements « à proximité » purgés', { count: n });
    })
    .catch((error: unknown) =>
      jsonLog('error', 'Purge « à proximité » en échec', { error: String(error) }),
    );
}, 3_600_000);

// Webhooks Splash360 (lot 23) : appels reçus de plus de 7 jours effacés, toutes les heures.
const splash360Purge = setInterval(() => {
  app
    .runSplash360Purge()
    .catch((error: unknown) =>
      jsonLog('error', 'Purge des webhooks Splash360 en échec', { error: String(error) }),
    );
}, 3_600_000);

function shutdown() {
  clearInterval(splash360Purge);
  clearInterval(expiry);
  clearInterval(proximityPurge);
  clearInterval(dispatcher);
  clearInterval(ambassador);
  server.close();
  void sql.end({ timeout: 5 }).then(() => process.exit(0));
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
