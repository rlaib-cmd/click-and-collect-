import { describe, expect, it } from 'vitest';
import { moveItem, orderOverrides } from './menu-order';

describe('ordre de la carte (lot 27)', () => {
  it('monte ou descend un élément d’un cran, jamais hors de la liste', () => {
    expect(moveItem(['a', 'b', 'c'], 'b', -1)).toEqual(['b', 'a', 'c']);
    expect(moveItem(['a', 'b', 'c'], 'b', 1)).toEqual(['a', 'c', 'b']);
    expect(moveItem(['a', 'b', 'c'], 'a', -1)).toBeNull();
    expect(moveItem(['a', 'b', 'c'], 'c', 1)).toBeNull();
    expect(moveItem(['a'], 'x', 1)).toBeNull();
  });

  it('donne un rang à tout le groupe et garde le masquage, sans toucher la mise en avant', () => {
    const out = orderOverrides(
      'product',
      ['b', 'a'],
      [
        { kind: 'product', itemId: 'a', hidden: true },
        { kind: 'category', itemId: 'b', hidden: true },
      ],
    );
    expect(out).toEqual([
      { kind: 'product', itemId: 'b', hidden: false, position: 0 },
      { kind: 'product', itemId: 'a', hidden: true, position: 1 },
    ]);
    expect(out.every((o) => !('featured' in o))).toBe(true);
  });
});
