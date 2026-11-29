import type { OptionGroupDto } from '@splash360/contracts';
import { messages } from '@splash360/i18n';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { OptionGroupCard } from './OptionGroupCard';

vi.mock('@/tenant/TenantProvider', async () => (await import('@/test/tenant')).tenantModule);

const p = messages.product;

const group = (patch: Partial<OptionGroupDto>): OptionGroupDto => ({
  id: 'g',
  name: 'Sauce',
  required: true,
  min: 1,
  max: 1,
  maxPerOption: 1,
  parentOptionId: null,
  options: [
    { id: 'bbq', name: 'Barbecue', priceCents: 0, available: true },
    { id: 'samourai', name: 'Samouraï', priceCents: 50, available: true },
    { id: 'curry', name: 'Curry', priceCents: 0, available: false },
  ],
  ...patch,
});

function renderGroup(g: OptionGroupDto, counts: Record<string, number> = {}) {
  const onToggle = vi.fn();
  const onStep = vi.fn();
  render(
    <OptionGroupCard
      group={g}
      chosen={[]}
      countOf={(id) => counts[id] ?? 0}
      onToggle={onToggle}
      onStep={onStep}
    />,
  );
  return { onToggle, onStep };
}

describe('OptionGroupCard', () => {
  it('un seul choix : boutons radio, consigne et mention « Obligatoire »', () => {
    const { onToggle } = renderGroup(group({}));
    expect(screen.getByRole('radiogroup')).toBeTruthy();
    expect(screen.getAllByRole('radio')).toHaveLength(3);
    expect(screen.getByText(p.required)).toBeTruthy();
    expect(screen.getByText(p.chooseOne)).toBeTruthy();
    fireEvent.click(screen.getByRole('radio', { name: /Samouraï/ }));
    expect(onToggle).toHaveBeenCalledWith('samourai');
  });

  it('une option indisponible est désactivée et l’annonce', () => {
    const { onToggle } = renderGroup(group({}));
    const curry = screen.getByRole('radio', { name: /Curry/ });
    expect(curry.getAttribute('aria-disabled')).toBe('true');
    expect(curry.textContent).toContain(messages.menu.unavailable);
    fireEvent.click(curry);
    expect(onToggle).not.toHaveBeenCalled();
  });

  it('plusieurs choix facultatifs : cases à cocher', () => {
    renderGroup(group({ required: false, min: 0, max: 2 }));
    expect(screen.getAllByRole('checkbox')).toHaveLength(3);
    expect(screen.getByText(p.optional)).toBeTruthy();
    expect(screen.getByText(p.upTo(2))).toBeTruthy();
  });

  it('même option plusieurs fois : un compteur par option disponible', () => {
    const { onStep } = renderGroup(group({ required: false, min: 0, max: 6, maxPerOption: 3 }), {
      bbq: 2,
    });
    expect(screen.queryByRole('radiogroup')).toBeNull();
    expect(screen.getByLabelText(p.optionQuantity('Barbecue', 2))).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: p.increaseOption('Barbecue') }));
    expect(onStep).toHaveBeenCalledWith('bbq', 1);
    fireEvent.click(screen.getByRole('button', { name: p.decreaseOption('Samouraï') }));
    expect(onStep).toHaveBeenCalledWith('samourai', -1);
    expect(screen.queryByRole('button', { name: p.increaseOption('Curry') })).toBeNull();
  });
});
