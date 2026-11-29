import type { QuoteRequest } from '@splash360/contracts';
import { messages } from '@splash360/i18n';
import { useEffect, useMemo, useState } from 'react';
import { ApiRequestError } from '@/api/client';
import { useQuote } from '@/api/hooks';
import type { CartAction, CartState } from '@/cart/cart';
import { issueText, promoRefusal, rewardRefusal } from './refusals';

/**
 * Devis du récapitulatif : la demande (identifiants, quantités, cadeaux, code promo), le devis
 * calculé par le serveur, et les refus qu'il faut corriger d'eux-mêmes : cadeaux refusés
 * (retirés du panier), code promo refusé au devis ou à la commande (retiré), chacun expliqué.
 */
export function useCheckoutQuote({
  cart,
  dispatch,
  memberToken,
  placeError,
}: {
  cart: CartState;
  dispatch: (action: CartAction) => void;
  memberToken: string | null;
  /** Erreur de la création de commande, s'il y en a une. */
  placeError: unknown;
}) {
  // Cadeaux choisis (palier + produit), retenus dans le panier : ils peuvent venir de l'écran
  // Avantages. Plusieurs s'additionnent (lot 28) ; une commande entièrement offerte est permise.
  const rewards = cart.rewards;
  // Code promo (lot 11) : contrôlé et calculé par le serveur au devis.
  const [promoCode, setPromoCode] = useState<string | null>(null);
  const [promoNotice, setPromoNotice] = useState<string | null>(null);

  const request: QuoteRequest | null = useMemo(
    () =>
      cart.lines.length === 0
        ? null
        : {
            mode: cart.setup.mode,
            address: cart.setup.mode === 'delivery' ? cart.setup.address : null,
            requestedTime: cart.setup.time,
            lines: cart.lines.map((l) => ({
              productId: l.productId,
              quantity: l.quantity,
              optionIds: [...l.optionIds],
              note: l.note,
            })),
            loyalty: memberToken
              ? {
                  memberToken,
                  rewardId: null,
                  rewards: rewards.map((r) => ({ rewardId: r.rewardId, productId: r.productId })),
                }
              : null,
            // Code promo et cadeaux ne se cumulent pas (lot 28) : le code attend sans cadeau.
            promoCode: rewards.length > 0 ? null : promoCode,
          },
    [cart, memberToken, rewards, promoCode],
  );
  const quote = useQuote(cart.restaurantId, request);
  const quoteError = quote.error instanceof ApiRequestError ? quote.error : null;
  // Cadeaux refusés par le serveur (points, produit retiré) : on les retire et on recalcule.
  const refusal = rewards.length > 0 ? rewardRefusal(quoteError) : undefined;
  const [rewardNotice, setRewardNotice] = useState<string | null>(null);
  // Code promo refusé : on le retire, on explique pourquoi et on recalcule sans lui.
  const quotePromoRefusal = promoCode !== null ? promoRefusal(quoteError) : undefined;
  // Code promo refusé au moment de commander (désactivé entre-temps) : on le retire et on l'explique.
  const placePromoRefusal = promoRefusal(placeError instanceof ApiRequestError ? placeError : null);
  useEffect(() => {
    if (!placePromoRefusal) return;
    setPromoCode(null);
    setPromoNotice(issueText(placePromoRefusal));
  }, [placePromoRefusal]);
  useEffect(() => {
    if (!quotePromoRefusal) return;
    setPromoCode(null);
    setPromoNotice(issueText(quotePromoRefusal));
  }, [quotePromoRefusal]);
  useEffect(() => {
    if (!refusal) return;
    dispatch({ type: 'clearRewards' });
    setRewardNotice(issueText(refusal));
  }, [refusal, dispatch]);

  return {
    request,
    quote,
    /** Code promo à appliquer (le devis dit s'il l'est) ; null pour le retirer. */
    applyPromo: (code: string | null) => {
      setPromoNotice(null);
      setPromoCode(code);
    },
    /** Explication sous le code promo : refus, ou code en attente tant qu'il y a des cadeaux. */
    promoNotice:
      promoNotice ?? (rewards.length > 0 && promoCode ? messages.loyalty.noPromoWithGifts : null),
    rewardNotice,
    clearRewardNotice: () => setRewardNotice(null),
  };
}
