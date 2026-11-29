import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { Chip } from './Chip';

vi.mock('@/tenant/TenantProvider', async () => (await import('@/test/tenant')).tenantModule);

describe('Chip', () => {
  it('affiche son libellé et répond au toucher', () => {
    const onPress = vi.fn();
    render(<Chip label="À emporter" selected onPress={onPress} />);
    const chip = screen.getByRole('radio', { name: 'À emporter' });
    fireEvent.click(chip);
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('ne répond pas quand il est désactivé', () => {
    const onPress = vi.fn();
    render(<Chip label="Livraison" selected={false} disabled onPress={onPress} />);
    const chip = screen.getByRole('radio', { name: 'Livraison' });
    expect(chip.getAttribute('aria-disabled')).toBe('true');
    fireEvent.click(chip);
    expect(onPress).not.toHaveBeenCalled();
  });
});
