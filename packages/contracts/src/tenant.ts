import { z } from 'zod';

/** Sous-domaine d'une enseigne : minuscules, chiffres et tirets (même règle que la base). */
export const subdomainSchema = z
  .string()
  .regex(/^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/, 'Sous-domaine invalide');

export const themeStyleSchema = z.object({
  header: z.enum(['plain', 'brand']),
  corners: z.enum(['rounded', 'pill', 'square']),
  uppercaseTitles: z.boolean(),
  pattern: z.enum(['none', 'checker']),
});

const DEFAULT_STYLE = {
  header: 'plain',
  corners: 'rounded',
  uppercaseTitles: false,
  pattern: 'none',
} as const;

export const tenantThemeSchema = z.object({
  primaryColor: z.string().regex(/^#[0-9A-Fa-f]{6}$/),
  mode: z.enum(['light', 'dark']),
  logoUrl: z.url({ protocol: /^https$/ }).nullable(),
  tagline: z.string().max(120).nullable(),
  /** Absent des anciennes réponses : style par défaut. */
  style: themeStyleSchema.default(DEFAULT_STYLE),
  /** Couleur du club fidélité ; null ou absente : couleur de l'enseigne. */
  loyaltyColor: z
    .string()
    .regex(/^#[0-9A-Fa-f]{6}$/)
    .nullable()
    .default(null),
  /**
   * Visuel d'accueil (affiche de campagne, ADR 0035) à la place du produit à la une ; null ou
   * absent : produit à la une. Les versions installées de l'application ignorent ce champ.
   */
  heroImageUrl: z
    .url({ protocol: /^https$/ })
    .nullable()
    .default(null),
});

/** Réponse de GET /v1/tenants/{subdomain}/config. */
export const tenantConfigSchema = z.object({
  tenant: z.object({
    id: z.uuid(),
    name: z.string().min(1),
    subdomain: subdomainSchema,
  }),
  theme: tenantThemeSchema,
  /** Vrai quand le thème est le brouillon (lien d'aperçu du back-office, lot 12). */
  preview: z.boolean().optional(),
});

export type TenantConfig = z.infer<typeof tenantConfigSchema>;
export type TenantThemeDto = z.infer<typeof tenantThemeSchema>;
export type ThemeStyleDto = z.infer<typeof themeStyleSchema>;

/** Documents légaux de l'enseigne (lot 27, ADR 0033). */
export const legalDocumentKindSchema = z.enum(['terms', 'loyalty_rules', 'privacy']);

/** Un document affiché dans l'application : version en vigueur, texte (null : pas encore publié). */
export const publicLegalDocumentSchema = z.object({
  version: z.string(),
  text: z.string().nullable(),
});

/**
 * GET /v1/tenants/:s/legal. `text` : conditions générales (champ historique, lu par les versions
 * installées de l'application) ; `documents` : les trois documents et leur version (lot 27).
 */
export const publicLegalSchema = z.object({
  text: z.string().nullable(),
  documents: z
    .object({
      terms: publicLegalDocumentSchema,
      loyalty_rules: publicLegalDocumentSchema,
      privacy: publicLegalDocumentSchema,
    })
    .optional(),
});

export type LegalDocumentKindDto = z.infer<typeof legalDocumentKindSchema>;
export type PublicLegal = z.infer<typeof publicLegalSchema>;
