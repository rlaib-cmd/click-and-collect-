import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { formatPrice } from '@/lib/format';
import { LinePrice } from './LinePrice';

vi.mock('@/tenant/TenantProvider', async () => (await import('@/test/tenant')).tenantModule);

/** Prix tel que Testing Library le lit (espaces insécables normalisées). */
const price = (cents: number) => formatPrice(cents).replace(/\u00a0/g, ' ');

describe('LinePrice', () => {
  it('affiche le prix d’une ligne sans cadeau, sans mention d’article offert', () => {
    const { container } = render(<LinePrice quantity={2} totalCents={1300} giftUnits={0} />);
    expect(screen.getByText(price(1300))).toBeTruthy();
    expect(container.textContent).not.toMatch(/offert|Cadeau/i);
  });

  it('affiche « Offert » et « Cadeau fidélité » quand l’unique article est offert', () => {
    render(<LinePrice quantity={1} totalCents={0} giftUnits={1} />);
    expect(screen.getByText('Offert')).toBeTruthy();
    expect(screen.getByText('Cadeau fidélité')).toBeTruthy();
  });

  it('garde le prix et affiche « dont 1 offert » quand une partie est offerte', () => {
    render(<LinePrice quantity={3} totalCents={1300} giftUnits={1} />);
    expect(screen.getByText(price(1300))).toBeTruthy();
    expect(screen.getByText('dont 1 offert')).toBeTruthy();
    expect(screen.queryByText('Offert')).toBeNull();
  });

  it('affiche « 2 cadeaux fidélité » quand toute une ligne de deux articles est offerte', () => {
    render(<LinePrice quantity={2} totalCents={0} giftUnits={2} />);
    expect(screen.getByText('Offert')).toBeTruthy();
    expect(screen.getByText('2 cadeaux fidélité')).toBeTruthy();
  });

  it('n’affiche rien pour une ligne dont le produit n’est plus à la carte', () => {
    const { container } = render(<LinePrice quantity={1} totalCents={500} giftUnits={1} blank />);
    expect(container.textContent).toBe('');
  });
});
