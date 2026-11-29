import AsyncStorage from '@react-native-async-storage/async-storage';
import { messages } from '@splash360/i18n';
import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PromoField } from './PromoField';

vi.mock('@/tenant/TenantProvider', async () => (await import('@/test/tenant')).tenantModule);

const t = messages.promo;

beforeEach(() => {
  vi.mocked(AsyncStorage.getItem).mockResolvedValue(null);
});

describe('PromoField', () => {
  it('met la saisie en majuscules et n’applique qu’à partir de trois caractères', () => {
    const onApply = vi.fn();
    render(<PromoField applied={null} notice={null} onApply={onApply} />);
    const input = screen.getByLabelText(t.title);
    const apply = screen.getByRole('button', { name: t.apply });

    fireEvent.change(input, { target: { value: 'bi' } });
    expect((input as HTMLInputElement).value).toBe('BI');
    expect(apply.getAttribute('aria-disabled')).toBe('true');
    fireEvent.click(apply);
    expect(onApply).not.toHaveBeenCalled();

    fireEvent.change(input, { target: { value: 'bienvenue ' } });
    expect(apply.getAttribute('aria-disabled')).toBeNull();
    fireEvent.click(apply);
    expect(onApply).toHaveBeenCalledWith('BIENVENUE');
  });

  it('montre le code appliqué et permet de le retirer', () => {
    const onApply = vi.fn();
    render(<PromoField applied="BIENVENUE" notice={null} onApply={onApply} />);
    expect(screen.getByText(t.applied('BIENVENUE'))).toBeTruthy();
    expect(screen.queryByLabelText(t.title)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: t.remove }));
    expect(onApply).toHaveBeenCalledWith(null);
  });

  it('propose les codes gardés sur l’appareil', async () => {
    vi.mocked(AsyncStorage.getItem).mockResolvedValue(JSON.stringify(['ETE24', 'NOEL']));
    const onApply = vi.fn();
    render(<PromoField applied={null} notice={null} onApply={onApply} />);
    fireEvent.click(await screen.findByRole('radio', { name: 'NOEL' }));
    expect(onApply).toHaveBeenCalledWith('NOEL');
    expect(screen.getByRole('radio', { name: 'ETE24' })).toBeTruthy();
  });

  it('explique un refus', () => {
    render(
      <PromoField
        applied={null}
        notice={messages.checkout.issue.promo_expired}
        onApply={vi.fn()}
      />,
    );
    expect(screen.getByRole('alert').textContent).toBe(messages.checkout.issue.promo_expired);
  });
});
