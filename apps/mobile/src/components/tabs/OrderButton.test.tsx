import { messages } from '@splash360/i18n';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { OrderButton } from './OrderButton';

vi.mock('@/tenant/TenantProvider', async () => (await import('@/test/tenant')).tenantModule);

describe('OrderButton (bouton central « Commander »)', () => {
  it('panier vide : libellé « Commander », sans pastille', () => {
    const { container } = render(<OrderButton selected={false} count={0} onPress={vi.fn()} />);
    const tab = screen.getByRole('tab', { name: messages.tabs.order });
    expect(tab.textContent).toBe('');
    expect(container.querySelector('svg')).not.toBeNull();
  });

  it('affiche le nombre d’articles en pastille et dans le libellé d’accessibilité', () => {
    render(<OrderButton selected={false} count={3} onPress={vi.fn()} />);
    const tab = screen.getByRole('tab', { name: 'Commander, 3 articles au panier' });
    expect(tab.textContent).toBe('3');
  });

  it('accorde le libellé au singulier', () => {
    render(<OrderButton selected count={1} onPress={vi.fn()} />);
    expect(screen.getByRole('tab', { name: messages.tabs.orderWithItems(1) })).toBeTruthy();
    expect(messages.tabs.orderWithItems(1)).toBe('Commander, 1 article au panier');
  });

  it('plafonne la pastille à « 99+ »', () => {
    render(<OrderButton selected={false} count={120} onPress={vi.fn()} />);
    expect(screen.getByRole('tab').textContent).toBe('99+');
    expect(screen.getByRole('tab').getAttribute('aria-label')).toBe(
      messages.tabs.orderWithItems(120),
    );
  });

  it('ouvre l’onglet au toucher', () => {
    const onPress = vi.fn();
    render(<OrderButton selected={false} count={0} onPress={onPress} />);
    fireEvent.click(screen.getByRole('tab'));
    expect(onPress).toHaveBeenCalledTimes(1);
  });
});
