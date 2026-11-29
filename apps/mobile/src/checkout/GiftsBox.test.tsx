import type { LoyaltyMemberDto, ProductDto } from '@splash360/contracts';
import { messages } from '@splash360/i18n';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { CartReward } from '@/cart/cart';
import { GiftsBox, type ActiveProgram, type GiftCatalog } from './GiftsBox';

vi.mock('@/tenant/TenantProvider', async () => (await import('@/test/tenant')).tenantModule);

const t = messages.loyalty;

const product = (id: string, name: string): ProductDto => ({
  id,
  name,
  description: null,
  priceCents: 250,
  imageUrl: null,
  available: true,
  allergens: [],
  optionGroups: [],
  featured: false,
  promo: null,
});

const coca = product('coca', 'Coca');
const sprite = product('sprite', 'Sprite');
const cookie = product('cookie', 'Cookie');
const catalog: GiftCatalog = {
  products: new Map([coca, sprite, cookie].map((p) => [p.id, p] as const)),
  categories: [
    { id: 'boissons', products: [coca, sprite] },
    { id: 'desserts', products: [cookie] },
  ],
};

const program: ActiveProgram = {
  enabled: true,
  name: 'Club',
  pointsPerEuro: 1,
  welcomePoints: 100,
  rewards: [
    {
      id: 'dessert',
      name: 'Un dessert',
      costPoints: 100,
      productIds: [],
      categoryIds: ['desserts'],
    },
    {
      id: 'boisson',
      name: 'Une boisson',
      costPoints: 30,
      productIds: [],
      categoryIds: ['boissons'],
    },
  ],
  demo: false,
  otp: false,
  partnerErasure: false,
};

const member = (points: number): LoyaltyMemberDto => ({
  name: 'Camille',
  email: null,
  phone: null,
  points,
  reservedPoints: 0,
  cardCode: 'CARD',
  birthDate: null,
  nextReward: null,
  history: [],
  historyScope: 'all',
});

function renderBox(points: number, chosen: readonly CartReward[]) {
  const onRemove = vi.fn();
  const onTake = vi.fn();
  render(
    <GiftsBox
      program={program}
      member={member(points)}
      chosen={chosen}
      catalog={catalog}
      notice={null}
      pointsEarned={3}
      onRemove={onRemove}
      onTake={onTake}
    />,
  );
  return { onRemove, onTake };
}

describe('GiftsBox (cadeaux du récapitulatif)', () => {
  it('liste les cadeaux choisis et les points encore libres', () => {
    renderBox(70, [
      { rewardId: 'boisson', productId: 'coca' },
      { rewardId: 'boisson', productId: 'sprite' },
    ]);
    expect(screen.getByText(t.giftsChosen)).toBeTruthy();
    expect(screen.getByText(`🎁 ${t.giftLine('Une boisson', 'Coca', 30)}`)).toBeTruthy();
    expect(screen.getByText(`🎁 ${t.giftLine('Une boisson', 'Sprite', 30)}`)).toBeTruthy();
    expect(screen.getByText(t.pointsLeft(10))).toBeTruthy();
    expect(screen.getByText(t.willEarn(3))).toBeTruthy();
  });

  it('« Retirer » retire le bon cadeau', () => {
    const { onRemove } = renderBox(70, [
      { rewardId: 'boisson', productId: 'coca' },
      { rewardId: 'boisson', productId: 'sprite' },
    ]);
    fireEvent.click(screen.getByRole('button', { name: t.giftRemoveLabel('Sprite') }));
    expect(onRemove).toHaveBeenCalledWith(1);
  });

  it('propose les produits d’un palier débloqué et ajoute celui qu’on touche', () => {
    const { onTake } = renderBox(50, []);
    expect(screen.queryByText(t.giftsChosen)).toBeNull();
    expect(screen.getByText(t.giftPick)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Sprite' }));
    expect(onTake).toHaveBeenCalledWith('boisson', sprite);
  });

  it('grise un palier trop cher, sans ses produits', () => {
    renderBox(50, []);
    expect(screen.getByText(t.rewardTooExpensive(50))).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Cookie' })).toBeNull();
  });

  it('désactive les produits d’un palier choisi qui n’a plus assez de points', () => {
    const { onTake } = renderBox(40, [{ rewardId: 'boisson', productId: 'coca' }]);
    expect(screen.getByText(t.pointsLeft(10))).toBeTruthy();
    const chosen = screen.getByRole('button', { name: `Coca, ${t.giftCount(1)}` });
    const other = screen.getByRole('button', { name: 'Sprite' });
    expect(chosen.getAttribute('aria-disabled')).toBe('true');
    expect(other.getAttribute('aria-disabled')).toBe('true');
    fireEvent.click(other);
    expect(onTake).not.toHaveBeenCalled();
  });
});
