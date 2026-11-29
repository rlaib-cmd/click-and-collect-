import type { OptionGroupDto } from '@splash360/contracts';
import { messages } from '@splash360/i18n';

/**
 * Consigne d'un groupe d'options : « Choisissez 1 option », « entre min et max », ou « jusqu'à
 * max » ; et, si une même option peut être prise plusieurs fois, combien de fois.
 */
export function groupHint(g: Pick<OptionGroupDto, 'min' | 'max' | 'maxPerOption'>): string {
  const base =
    g.min === 1 && g.max === 1
      ? messages.product.chooseOne
      : g.min > 0
        ? messages.product.chooseBetween(g.min, g.max)
        : messages.product.upTo(g.max);
  return g.maxPerOption > 1 ? `${base} · ${messages.product.perOptionHint(g.maxPerOption)}` : base;
}
