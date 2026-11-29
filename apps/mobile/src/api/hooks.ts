import { readinessInterval, trackingInterval } from '@/lib/polling';
import {
  ambassadorConfigSchema,
  ambassadorEntriesSchema,
  ambassadorEntrySchema,
  ambassadorProfileSchema,
  photoCheckResponseSchema,
  ticketPhotoResponseSchema,
  type PhotoCheckRequest,
  availabilitySchema,
  type AmbassadorEntryRequest,
  deliveryCheckSchema,
  geoSearchSchema,
  menuSchema,
  orderTrackingSchema,
  paymentSessionSchema,
  posReadinessSchema,
  placedOrderSchema,
  quoteSchema,
  restaurantListSchema,
  slotsSchema,
  type AddressDto,
  type PlaceOrderRequest,
  type QuoteRequest,
  memberOrdersSchema,
} from '@splash360/contracts';
import { queryOptions, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { OrderMode } from '@/cart/cart';
import { useCart } from '@/cart/CartProvider';
import { useTenant } from '@/tenant/TenantProvider';
import { getPushToken } from '@/notifications/register';
import { API_URL, apiGet, apiPost, ApiRequestError } from './client';

/** Restaurants de l'enseigne : mêmes clé et requête pour l'écran et le chargement au lancement. */
export const restaurantsQuery = (sub: string) =>
  queryOptions({
    queryKey: ['restaurants', sub],
    queryFn: () => apiGet(`/v1/tenants/${sub}/restaurants`, restaurantListSchema),
  });

/** Carte d'un restaurant au prix d'un mode : partagée par les écrans et le chargement au lancement. */
export const menuQuery = (sub: string, restaurantId: string, mode: OrderMode) =>
  queryOptions({
    queryKey: ['menu', sub, restaurantId, mode],
    queryFn: () =>
      apiGet(`/v1/tenants/${sub}/restaurants/${restaurantId}/menu?mode=${mode}`, menuSchema),
    staleTime: 60_000,
  });

export function useRestaurants() {
  const { config } = useTenant();
  return useQuery({
    ...restaurantsQuery(config.tenant.subdomain),
    select: (data) => data.restaurants,
  });
}

/** Carte au prix du mode choisi (à emporter ou livraison : prix par mode Splash360). */
export function useMenu(restaurantId: string) {
  const { config } = useTenant();
  const { cart } = useCart();
  return useQuery({
    ...menuQuery(config.tenant.subdomain, restaurantId, cart.setup.mode),
    enabled: restaurantId.length > 0,
  });
}

export function useAvailability(restaurantId: string | null) {
  const { config } = useTenant();
  const sub = config.tenant.subdomain;
  return useQuery({
    queryKey: ['availability', sub, restaurantId],
    queryFn: () =>
      apiGet(
        `/v1/tenants/${sub}/restaurants/${restaurantId ?? ''}/availability`,
        availabilitySchema,
      ),
    enabled: restaurantId !== null,
    refetchInterval: 60_000,
  });
}

export function useSlots(
  restaurantId: string | null,
  mode: 'pickup' | 'delivery',
  date: string | null,
) {
  const { config } = useTenant();
  const sub = config.tenant.subdomain;
  return useQuery({
    queryKey: ['slots', sub, restaurantId, mode, date],
    queryFn: () =>
      apiGet(
        `/v1/tenants/${sub}/restaurants/${restaurantId ?? ''}/slots?mode=${mode}&date=${date ?? ''}`,
        slotsSchema,
      ),
    enabled: restaurantId !== null && date !== null,
  });
}

/** `place` : rue ou ville acceptée (choix du restaurant) ; `address` : numéro et rue (livraison). */
export function useAddressSearch(query: string, scope: 'address' | 'place' = 'address') {
  const { config } = useTenant();
  const sub = config.tenant.subdomain;
  const q = query.trim();
  const extra = scope === 'place' ? '&scope=place' : '';
  return useQuery({
    queryKey: ['geo', sub, scope, q],
    queryFn: () =>
      apiGet(`/v1/tenants/${sub}/geo/search?q=${encodeURIComponent(q)}${extra}`, geoSearchSchema),
    enabled: q.length >= 3,
    staleTime: 5 * 60_000,
    select: (d) => d.results,
  });
}

export function useDeliveryCheck(restaurantId: string | null, address: AddressDto | null) {
  const { config } = useTenant();
  const sub = config.tenant.subdomain;
  return useQuery({
    queryKey: ['delivery-check', sub, restaurantId, address?.label],
    queryFn: () =>
      apiPost(
        `/v1/tenants/${sub}/restaurants/${restaurantId ?? ''}/delivery-check`,
        address,
        deliveryCheckSchema,
      ),
    enabled: restaurantId !== null && address !== null,
  });
}

export function useQuote(restaurantId: string | null, request: QuoteRequest | null) {
  const { config } = useTenant();
  const sub = config.tenant.subdomain;
  return useQuery({
    queryKey: ['quote', sub, restaurantId, request],
    queryFn: () =>
      apiPost(`/v1/tenants/${sub}/restaurants/${restaurantId ?? ''}/quote`, request, quoteSchema),
    enabled: restaurantId !== null && request !== null,
    retry: (count, error) =>
      error instanceof ApiRequestError && error.code === 'network' && count < 2,
  });
}

export function usePlaceOrder() {
  const { config } = useTenant();
  const sub = config.tenant.subdomain;
  return useMutation({
    mutationFn: (body: PlaceOrderRequest) =>
      apiPost(`/v1/tenants/${sub}/orders`, body, placedOrderSchema),
  });
}

/** Suivi de commande, rafraîchi selon `trackingInterval`. */
export function useOrderTracking(
  orderId: string,
  accessToken: string | null,
  options: { bannerOnly?: boolean } = {},
) {
  const { config } = useTenant();
  const sub = config.tenant.subdomain;
  return useQuery({
    queryKey: ['order', sub, orderId],
    queryFn: () =>
      apiGet(`/v1/tenants/${sub}/orders/${orderId}`, orderTrackingSchema, (input, init) =>
        fetch(input, { ...init, headers: { Authorization: `Bearer ${accessToken ?? ''}` } }),
      ),
    enabled: accessToken !== null,
    refetchInterval: (query) =>
      trackingInterval(query.state.data?.status, {
        failed: query.state.status === 'error',
        bannerOnly: options.bannerOnly,
      }),
  });
}

/**
 * Caisse du restaurant prête à accepter la commande (ADR 0018) : interrogée chaque seconde
 * tant qu'elle répond « waiting » ; le paiement n'est proposé qu'à « ready ».
 */
export function usePosReadiness(orderId: string, accessToken: string | null, enabled: boolean) {
  const { config } = useTenant();
  const sub = config.tenant.subdomain;
  return useQuery({
    queryKey: ['pos-readiness', sub, orderId],
    queryFn: () =>
      apiGet(
        `/v1/tenants/${sub}/orders/${orderId}/pos-readiness`,
        posReadinessSchema,
        (input, init) =>
          fetch(input, { ...init, headers: { Authorization: `Bearer ${accessToken ?? ''}` } }),
      ),
    enabled: enabled && accessToken !== null,
    refetchInterval: (query) =>
      readinessInterval(query.state.data?.state, query.state.status === 'error'),
    gcTime: 0,
  });
}

export function usePaymentSession(orderId: string, accessToken: string | null) {
  const { config } = useTenant();
  const sub = config.tenant.subdomain;
  return useMutation({
    mutationFn: () =>
      apiPost(
        `/v1/tenants/${sub}/orders/${orderId}/payment`,
        {},
        paymentSessionSchema,
        (input, init) =>
          fetch(input, {
            ...init,
            headers: { ...(init?.headers ?? {}), Authorization: `Bearer ${accessToken ?? ''}` },
          }),
      ),
  });
}

/** Abonne l'appareil aux notifications de la commande (une fois par commande). */
export function useRegisterPushToken(
  orderId: string,
  accessToken: string | null,
  enabled: boolean,
) {
  const { config } = useTenant();
  const sub = config.tenant.subdomain;
  return useQuery({
    queryKey: ['push-token', sub, orderId],
    queryFn: async () => {
      const token = await getPushToken();
      if (!token) return false;
      const res = await fetch(`${API_URL}/v1/tenants/${sub}/orders/${orderId}/push-token`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken ?? ''}`,
        },
        body: JSON.stringify({ token }),
      });
      return res.ok;
    },
    enabled: enabled && accessToken !== null,
    staleTime: Infinity,
    retry: false,
  });
}

/** « Mes commandes » (lot 11) : historique du membre connecté, par pages de 20. */
export function useMemberOrders(memberToken: string | null, before: number | null) {
  const { config } = useTenant();
  const sub = config.tenant.subdomain;
  return useQuery({
    queryKey: ['member-orders', sub, memberToken, before],
    queryFn: () =>
      apiGet(
        `/v1/tenants/${sub}/loyalty/me/orders${before ? `?before=${before}` : ''}`,
        memberOrdersSchema,
        (input, init) =>
          fetch(input, { ...init, headers: { Authorization: `Bearer ${memberToken ?? ''}` } }),
      ),
    enabled: memberToken !== null,
  });
}

/** Programme Ambassadeur de l'enseigne (lot 15, ADR 0019). */
export function useAmbassador() {
  const { config } = useTenant();
  const sub = config.tenant.subdomain;
  return useQuery({
    queryKey: ['ambassador', sub],
    queryFn: () => apiGet(`/v1/tenants/${sub}/ambassador`, ambassadorConfigSchema),
    staleTime: 5 * 60_000,
  });
}

/** Requête authentifiée du membre (méthode imposée pour PUT). */
const memberFetch =
  (memberToken: string | null, method?: 'PUT'): typeof fetch =>
  (input, init) =>
    fetch(input, {
      ...init,
      ...(method ? { method } : {}),
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${memberToken ?? ''}` },
    });

/** Participation « story » d'un membre : enregistrée en attente de vérification. */
export function useAmbassadorEntry(memberToken: string | null) {
  const { config } = useTenant();
  const sub = config.tenant.subdomain;
  const client = useQueryClient();
  return useMutation({
    mutationFn: (body: AmbassadorEntryRequest) =>
      apiPost(
        `/v1/tenants/${sub}/ambassador/entries`,
        body,
        ambassadorEntrySchema,
        memberFetch(memberToken),
      ),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ['ambassador-entries', sub] });
      void client.invalidateQueries({ queryKey: ['ambassador-profile', sub] });
    },
  });
}

/** Participations du membre et leur étape (lot 17) : historique dans Compte. */
export function useAmbassadorEntries(memberToken: string | null) {
  const { config } = useTenant();
  const sub = config.tenant.subdomain;
  return useQuery({
    queryKey: ['ambassador-entries', sub, memberToken],
    queryFn: () =>
      apiGet(
        `/v1/tenants/${sub}/ambassador/entries`,
        ambassadorEntriesSchema,
        memberFetch(memberToken),
      ),
    enabled: memberToken !== null,
  });
}

/** Compte Instagram mémorisé du membre (lot 17) : saisi une fois, modifiable. */
export function useAmbassadorProfile(memberToken: string | null) {
  const { config } = useTenant();
  const sub = config.tenant.subdomain;
  return useQuery({
    queryKey: ['ambassador-profile', sub, memberToken],
    queryFn: () =>
      apiGet(
        `/v1/tenants/${sub}/ambassador/profile`,
        ambassadorProfileSchema,
        memberFetch(memberToken),
      ),
    enabled: memberToken !== null,
  });
}

export function useSaveAmbassadorProfile(memberToken: string | null) {
  const { config } = useTenant();
  const sub = config.tenant.subdomain;
  const client = useQueryClient();
  return useMutation({
    mutationFn: (instagramHandle: string) =>
      apiPost(
        `/v1/tenants/${sub}/ambassador/profile`,
        { instagramHandle },
        ambassadorProfileSchema,
        memberFetch(memberToken, 'PUT'),
      ),
    onSuccess: (data) => {
      client.setQueryData(['ambassador-profile', sub, memberToken], data);
    },
  });
}

/** Analyse de la photo (lot 17) : la photo est envoyée pour vérification, jamais conservée. */
export function usePhotoCheck(memberToken: string | null) {
  const { config } = useTenant();
  const sub = config.tenant.subdomain;
  return useMutation({
    mutationFn: (body: PhotoCheckRequest) =>
      apiPost(
        `/v1/tenants/${sub}/ambassador/photo-check`,
        body,
        photoCheckResponseSchema,
        memberFetch(memberToken),
      ),
  });
}

/** « Achat vérifié » (lot 20) : lecture du ticket de caisse photographié (jamais conservé). */
export function useTicketPhoto(memberToken: string | null) {
  const { config } = useTenant();
  const sub = config.tenant.subdomain;
  return useMutation({
    mutationFn: (body: PhotoCheckRequest) =>
      apiPost(
        `/v1/tenants/${sub}/ambassador/ticket-photo`,
        body,
        ticketPhotoResponseSchema,
        memberFetch(memberToken),
      ),
  });
}
