import { messages } from '@splash360/i18n';
import { describe, expect, it } from 'vitest';
import { groupHint } from './groupHint';

const p = messages.product;

describe('groupHint', () => {
  it('une option obligatoire parmi plusieurs', () => {
    expect(groupHint({ min: 1, max: 1, maxPerOption: 1 })).toBe(p.chooseOne);
  });

  it('un nombre de choix encadré', () => {
    expect(groupHint({ min: 2, max: 3, maxPerOption: 1 })).toBe(p.chooseBetween(2, 3));
    expect(groupHint({ min: 1, max: 4, maxPerOption: 1 })).toBe(p.chooseBetween(1, 4));
  });

  it('des choix facultatifs', () => {
    expect(groupHint({ min: 0, max: 5, maxPerOption: 1 })).toBe(p.upTo(5));
  });

  it('ajoute le nombre de fois qu’une même option peut être prise', () => {
    expect(groupHint({ min: 0, max: 6, maxPerOption: 3 })).toBe(
      `${p.upTo(6)} · ${p.perOptionHint(3)}`,
    );
  });
});
