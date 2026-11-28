import { z } from 'zod';

export const loyaltyRewardSchema = z.object({
  id: z.string(),
  name: z.string(),
  costPoints: z.number().int().positive(),
  /** Palier (lot 11) : produits de la carte au choix. */
  productIds: z.array(z.string()),
  /** Catégories entières de la carte au choix (lot 16) : tous leurs produits sont offerts. */
  categoryIds: z.array(z.string()).default([]),
});

/** Back-office (lot 16) : catégories de la carte offertes par chaque palier. */
export const rewardCategoriesSchema = z.object({
  rewards: z.array(
    z.object({
      id: z.string().min(1).max(100),
      categoryIds: z.array(z.string().min(1).max(100)).max(30),
    }),
  ),
});
export type RewardCategoriesDto = z.infer<typeof rewardCategoriesSchema>;

/** Réponse de GET /v1/tenants/{subdomain}/loyalty/program. */
/** Délai annoncé pour l'effacement du compte chez le partenaire de fidélité (ADR 0028). */
export const PARTNER_ERASURE_DAYS = 30;

export const loyaltyProgramSchema = z.discriminatedUnion('enabled', [
  z.object({ enabled: z.literal(false) }),
  z.object({
    enabled: z.literal(true),
    name: z.string(),
    pointsPerEuro: z.number().int().nonnegative(),
    welcomePoints: z.number().int().nonnegative(),
    rewards: z.array(loyaltyRewardSchema),
    /** Données de test : connexion par e-mail sans vérification (ADR 0009). */
    demo: z.boolean(),
    /** Connexion par code reçu par SMS ou e-mail (lot 10, ADR 0012). */
    otp: z.boolean(),
    /**
     * Effacement du compte chez le partenaire de fidélité sur demande, sous 30 jours (YouFID,
     * ADR 0028) : l'application l'annonce avant et après « Supprimer mon compte ».
     */
    partnerErasure: z.boolean().default(false),
  }),
]);

/**
 * Consentements de l'inscription (RGPD, ADR 0032). Obligatoires : conditions générales, règlement
 * du club, âge (15 ans ou plus) ; facultatifs : offres par SMS et par e-mail (jamais cochés par
 * défaut). Une ancienne version de l'application n'envoie que `acceptedTerms: true` : toujours
 * acceptée, journalisée comme telle (offres refusées).
 */
export const signupConsentFields = {
  acceptedLoyaltyRules: z.boolean().optional(),
  ageConfirmed: z.boolean().optional(),
  marketingSms: z.boolean().optional(),
  marketingEmail: z.boolean().optional(),
};

type SignupConsentInput = {
  acceptedTerms?: boolean | undefined;
  acceptedLoyaltyRules?: boolean | undefined;
  ageConfirmed?: boolean | undefined;
  marketingSms?: boolean | undefined;
  marketingEmail?: boolean | undefined;
};

/** Le formulaire actuel envoie au moins une des nouvelles cases ; il doit alors être complet. */
function checkSignupConsents(v: SignupConsentInput, ctx: z.RefinementCtx) {
  if (v.acceptedTerms !== true) return;
  const current =
    v.acceptedLoyaltyRules !== undefined ||
    v.ageConfirmed !== undefined ||
    v.marketingSms !== undefined ||
    v.marketingEmail !== undefined;
  if (!current) return;
  if (v.acceptedLoyaltyRules !== true)
    ctx.addIssue({
      code: 'custom',
      path: ['acceptedLoyaltyRules'],
      message: 'Règlement du club à accepter',
    });
  if (v.ageConfirmed !== true)
    ctx.addIssue({ code: 'custom', path: ['ageConfirmed'], message: 'Âge minimal : 15 ans' });
}

export const loyaltyJoinRequestSchema = z
  .object({
    name: z.string().trim().min(2).max(100),
    email: z.email().max(200),
    phone: z
      .string()
      .trim()
      .regex(/^\+?[0-9 .-]{10,20}$/, 'Numéro de téléphone invalide')
      .nullable(),
    acceptedTerms: z.literal(true),
    ...signupConsentFields,
  })
  .superRefine(checkSignupConsents);

export const loyaltyLoginRequestSchema = z.object({ email: z.email().max(200) });

export const otpChannelSchema = z.enum(['sms', 'email']);

/** POST /loyalty/otp/start : envoie un code au mobile (SMS) ou à l'adresse e-mail. */
export const otpStartRequestSchema = z.object({
  channel: otpChannelSchema,
  /** Numéro de mobile français (06…, +33…) ou adresse e-mail selon le canal. */
  identifier: z.string().trim().min(3).max(200),
});

/** Même réponse qu'un compte existe ou non. */
export const otpStartResponseSchema = z.object({
  sent: z.literal(true),
  /** Identifiant normalisé (+33…, e-mail en minuscules), à renvoyer avec le code. */
  identifier: z.string(),
  /** Délai avant de pouvoir redemander un code. */
  resendInSeconds: z.number().int().nonnegative(),
  /** Recette sans prestataire d'envoi uniquement : le code, pour tester. Jamais en production. */
  debugCode: z.string().optional(),
});

/** POST /loyalty/otp/verify : code reçu ; prénom et CGU lors d'une création de compte. */
export const otpVerifyRequestSchema = z
  .object({
    channel: otpChannelSchema,
    identifier: z.string().trim().min(3).max(200),
    code: z
      .string()
      .trim()
      .regex(/^\d{6}$/, 'Code à 6 chiffres'),
    name: z.string().trim().min(2).max(100).optional(),
    acceptedTerms: z.literal(true).optional(),
    ...signupConsentFields,
  })
  .superRefine(checkSignupConsents);

export const loyaltyMovementSchema = z.object({
  kind: z.enum(['welcome', 'earn', 'redeem', 'adjust']),
  points: z.number().int(),
  label: z.string(),
  at: z.iso.datetime(),
});

/** Réponse de GET /loyalty/me (en-tête Authorization: Bearer <jeton de membre>). */
export const loyaltyMemberSchema = z.object({
  name: z.string(),
  /** null : compte créé avec le seul téléphone. */
  email: z.string().nullable(),
  /** Mobile au format international (+33…). */
  phone: z.string().nullable(),
  points: z.number().int().nonnegative(),
  /** Points réservés par les cadeaux des commandes en cours, pas encore débités (ADR 0013). */
  reservedPoints: z.number().int().nonnegative().default(0),
  /** Contenu du QR code à présenter en caisse. */
  cardCode: z.string(),
  /** Date de naissance AAAA-MM-JJ, facultative (lot 16). */
  birthDate: z.iso.date().nullable().default(null),
  /** Prochaine récompense pas encore atteinte avec les points disponibles ; null si toutes le sont. */
  nextReward: z
    .object({ name: z.string(), costPoints: z.number().int(), missingPoints: z.number().int() })
    .nullable(),
  history: z.array(loyaltyMovementSchema),
  /**
   * Lot 21 : « app » quand la fidélité vient de YouFID, l'historique ne montre que les opérations
   * faites par l'application (passages en magasin absents) ; « all » sinon.
   */
  historyScope: z.enum(['all', 'app']).default('all'),
});

/** Réponse de l'adhésion et de la connexion. */
export const loyaltySessionSchema = z.object({
  /** Jeton secret du membre, conservé par l'application. */
  memberToken: z.string().min(20),
  member: loyaltyMemberSchema,
});

/** Réponse de la vérification : session ouverte, ou prénom demandé pour créer le compte. */
export const otpVerifyResponseSchema = z.union([
  loyaltySessionSchema,
  z.object({ needsName: z.literal(true) }),
]);

/** GET /loyalty/me/orders : historique du membre (lot 11). */
export const memberOrdersSchema = z.object({
  orders: z.array(
    z.object({
      orderId: z.uuid(),
      number: z.number().int(),
      status: z.string(),
      mode: z.enum(['pickup', 'delivery']),
      paymentMethod: z.enum(['online', 'on_site']),
      totalCents: z.number().int().nonnegative(),
      createdAt: z.iso.datetime(),
      restaurantId: z.uuid(),
      restaurantName: z.string(),
      /** Articles, avec de quoi « Recommander » (prix recalculés au devis). */
      items: z.array(
        z.object({
          name: z.string(),
          quantity: z.number().int().positive(),
          productId: z.string(),
          optionIds: z.array(z.string()),
          note: z.string().nullable(),
        }),
      ),
      /** Jeton de suivi de la commande, remis seulement à son membre. */
      accessToken: z.string(),
    }),
  ),
  /** Numéro à passer en `before` pour la page suivante ; null s'il n'y en a plus. */
  nextBefore: z.number().int().nullable(),
});

export type MemberOrdersDto = z.infer<typeof memberOrdersSchema>;
/**
 * PATCH /loyalty/me (lot 16) : le membre complète son profil après l'inscription. Tous les champs
 * sont facultatifs ; absent = inchangé, null ou vide = effacé (sauf le prénom).
 */
export const memberProfileUpdateSchema = z.object({
  name: z.string().trim().min(2).max(100).optional(),
  email: z
    .union([z.email().max(200), z.literal(''), z.null()])
    .optional()
    .transform((v) => (v === '' ? null : v)),
  birthDate: z
    .union([z.iso.date(), z.literal(''), z.null()])
    .optional()
    .transform((v) => (v === '' ? null : v))
    .refine(
      (v) =>
        v === undefined ||
        v === null ||
        (v >= '1900-01-01' && v <= new Date().toISOString().slice(0, 10)),
      {
        message: 'Date de naissance invalide',
      },
    ),
});
export type MemberProfileUpdateDto = z.input<typeof memberProfileUpdateSchema>;

export const consentKindSchema = z.enum([
  'terms',
  'loyalty_rules',
  'age',
  'privacy_notice',
  'marketing_sms',
  'marketing_email',
]);

/**
 * GET et PATCH /loyalty/me/consents (ADR 0032) : préférences de communication du membre et date
 * d'acceptation des documents (lecture seule). null : aucune trace (compte créé avant le lot RGPD).
 */
export const memberConsentsSchema = z.object({
  termsAcceptedAt: z.iso.datetime().nullable(),
  termsVersion: z.string().nullable(),
  loyaltyRulesAcceptedAt: z.iso.datetime().nullable(),
  loyaltyRulesVersion: z.string().nullable(),
  marketingSms: z.boolean(),
  marketingEmail: z.boolean(),
});

/** PATCH /loyalty/me/consents : retrait ou accord, canal par canal ; absent = inchangé. */
export const memberConsentsUpdateSchema = z
  .object({ marketingSms: z.boolean().optional(), marketingEmail: z.boolean().optional() })
  .strict()
  .refine((v) => v.marketingSms !== undefined || v.marketingEmail !== undefined, {
    message: 'Aucune préférence à modifier',
  });

export type MemberConsentsDto = z.infer<typeof memberConsentsSchema>;
export type MemberConsentsUpdate = z.infer<typeof memberConsentsUpdateSchema>;
export type ConsentKindDto = z.infer<typeof consentKindSchema>;
export type LoyaltyProgramDto = z.infer<typeof loyaltyProgramSchema>;
export type LoyaltyRewardDto = z.infer<typeof loyaltyRewardSchema>;
export type LoyaltyMemberDto = z.infer<typeof loyaltyMemberSchema>;
export type LoyaltySession = z.infer<typeof loyaltySessionSchema>;
export type LoyaltyJoinRequest = z.input<typeof loyaltyJoinRequestSchema>;
export type OtpChannel = z.infer<typeof otpChannelSchema>;
export type OtpStartRequest = z.infer<typeof otpStartRequestSchema>;
export type OtpStartResponse = z.infer<typeof otpStartResponseSchema>;
export type OtpVerifyRequest = z.infer<typeof otpVerifyRequestSchema>;
export type OtpVerifyResponse = z.infer<typeof otpVerifyResponseSchema>;
