import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { BELLA_RESTO, GREEN_RESTO, sessionToken, testSetup } from '../test-fixtures';
import { dashboardKind } from './gateway';

/** Tableau de bord Stripe du restaurant (lot 27). */
describe('type de tableau de bord d’un compte connecté', () => {
  it('suit controller.stripe_dashboard, puis l’ancien type de compte', () => {
    expect(dashboardKind({ controller: { stripe_dashboard: { type: 'full' } } })).toBe('full');
    expect(dashboardKind({ controller: { stripe_dashboard: { type: 'express' } } })).toBe(
      'express',
    );
    expect(dashboardKind({ controller: { stripe_dashboard: { type: 'none' } } })).toBe('none');
    expect(dashboardKind({ type: 'express' })).toBe('express');
    expect(dashboardKind({ type: 'standard' })).toBe('full');
    expect(dashboardKind({ type: 'custom' })).toBe('none');
  });
});

describe('lien vers le tableau de bord Stripe', () => {
  const linkSchema = z.object({ url: z.url(), kind: z.enum(['express', 'full']) });
  const call = async (setup: ReturnType<typeof testSetup>, email: string, resto: string) =>
    setup.app.request(`/v1/admin/restaurants/${resto}/stripe/dashboard`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${await sessionToken(email)}` },
    });

  it('donne au propriétaire le lien du compte de son restaurant, journalisé', async () => {
    const setup = testSetup();
    const res = await call(setup, 'gerant@bella.test', BELLA_RESTO);
    expect(res.status).toBe(200);
    expect(linkSchema.parse(await res.json()).url).toContain('acct_bella');
    expect(setup.stripe.dashboards).toEqual(['acct_bella']);
    expect(setup.admin.audit.at(-1)).toMatchObject({ action: 'stripe.dashboard' });
  });

  it('refuse sans compte Stripe, sans droit paiement, ou pour une autre enseigne', async () => {
    const setup = testSetup();
    expect((await call(setup, 'gerant@greenbowl.test', GREEN_RESTO)).status).toBe(409);
    expect((await call(setup, 'manager@bella.test', BELLA_RESTO)).status).toBe(403);
    expect((await call(setup, 'gerant@greenbowl.test', BELLA_RESTO)).status).toBe(404);
    expect(setup.stripe.dashboards).toEqual([]);
  });
});
