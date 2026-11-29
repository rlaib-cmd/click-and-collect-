import type { TenantConfig } from '@splash360/contracts';
import { buildPalette, DEFAULT_STYLE, radiiFor } from '@splash360/theme';

/**
 * Enseigne de test (lot 29) : remplace `useTenant` dans les tests de composants, sans charger la
 * configuration depuis l'API. Usage :
 * `vi.mock('@/tenant/TenantProvider', async () => (await import('@/test/tenant')).tenantModule);`
 */
const config: TenantConfig = {
  tenant: { id: '00000000-0000-4000-8000-000000000001', name: 'Bella', subdomain: 'bella' },
  theme: {
    primaryColor: '#F5C518',
    mode: 'light',
    logoUrl: null,
    tagline: null,
    style: DEFAULT_STYLE,
    loyaltyColor: '#7A3DB8',
    heroImageUrl: null,
  },
};

export const testTenant = {
  config,
  palette: buildPalette(config.theme),
  style: config.theme.style,
  radii: radiiFor(config.theme.style.corners),
};

export const tenantModule = { useTenant: () => testTenant };
