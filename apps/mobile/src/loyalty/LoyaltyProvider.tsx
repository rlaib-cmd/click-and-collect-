import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  loyaltyMemberSchema,
  loyaltyProgramSchema,
  loyaltySessionSchema,
  otpStartResponseSchema,
  otpVerifyResponseSchema,
  type LoyaltyJoinRequest,
  type MemberProfileUpdateDto,
  type OtpChannel,
  type OtpStartResponse,
  type OtpVerifyRequest,
  type LoyaltyMemberDto,
  type LoyaltyProgramDto,
} from '@splash360/contracts';
import { queryOptions, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { z } from 'zod';
import { apiGet, apiPatch, apiPost, apiSend, ApiRequestError } from '@/api/client';
import { disableProximity } from '@/proximity/geofence';
import { useTenant } from '@/tenant/TenantProvider';
import { deleteAccount, type DeletionOutcome } from './account-deletion';

interface LoyaltyContextValue {
  /** undefined : programme en cours de chargement. */
  readonly program: LoyaltyProgramDto | undefined;
  readonly enabled: boolean;
  /** Jeton du membre connecté, conservé sur l'appareil ; null hors connexion. */
  readonly memberToken: string | null;
  readonly member: LoyaltyMemberDto | null;
  readonly memberLoading: boolean;
  readonly join: (input: LoyaltyJoinRequest) => Promise<void>;
  readonly login: (email: string) => Promise<void>;
  /** Connexion par code (lot 10) : envoi du code par SMS ou e-mail. */
  readonly startCode: (channel: OtpChannel, identifier: string) => Promise<OtpStartResponse>;
  /** Vérifie le code : session ouverte, ou prénom demandé pour créer le compte. */
  readonly verifyCode: (input: OtpVerifyRequest) => Promise<'connected' | 'needsName'>;
  readonly logout: () => void;
  readonly refresh: () => void;
  /** Compte tout juste créé : écran « Fais connaissance » à montrer avant la carte (lot 16). */
  readonly welcome: boolean;
  readonly finishWelcome: () => void;
  /** Prénom, e-mail, date de naissance (tous facultatifs sauf le prénom déjà connu). */
  readonly updateProfile: (input: MemberProfileUpdateDto) => Promise<void>;
  /**
   * « Supprimer mon compte » (ADR 0028) : effacement côté serveur, puis bons plans à proximité
   * arrêtés et déconnexion locale. Lève une erreur si le serveur n'a pas confirmé.
   */
  readonly deleteAccount: () => Promise<void>;
  /** Compte tout juste supprimé : message à montrer à l'accueil, jusqu'à sa fermeture. */
  readonly farewell: DeletionOutcome | null;
  readonly dismissFarewell: () => void;
}

const LoyaltyContext = createContext<LoyaltyContextValue | null>(null);

export function useLoyalty(): LoyaltyContextValue {
  const value = useContext(LoyaltyContext);
  if (!value) throw new Error('useLoyalty doit être utilisé sous <LoyaltyProvider>');
  return value;
}

/** Jeton du membre conservé sur l'appareil (lu aussi par le chargement au lancement). */
export const loyaltyStorageKey = (subdomain: string) => `splash360:fidelite:${subdomain}`;
const storageKey = loyaltyStorageKey;

/** Programme du club : mêmes clé et requête pour l'écran et le chargement au lancement. */
export const loyaltyProgramQuery = (sub: string) =>
  queryOptions({
    queryKey: ['loyalty-program', sub],
    queryFn: () => apiGet(`/v1/tenants/${sub}/loyalty/program`, loyaltyProgramSchema),
    staleTime: 5 * 60_000,
  });

/** Compte du membre connecté (points, cadeaux). */
export const loyaltyMemberQuery = (sub: string, memberToken: string | null) =>
  queryOptions({
    queryKey: ['loyalty-me', sub, memberToken],
    queryFn: () =>
      apiGet(`/v1/tenants/${sub}/loyalty/me`, loyaltyMemberSchema, (input, init) =>
        fetch(input, { ...init, headers: { Authorization: `Bearer ${memberToken ?? ''}` } }),
      ),
    retry: (count, error) =>
      !(error instanceof ApiRequestError && error.status === 401) && count < 2,
  });

/** Club fidélité de l'enseigne : programme, compte du client et ses points (lot 8). */
export function LoyaltyProvider({ children }: { children: ReactNode }) {
  const { config } = useTenant();
  const sub = config.tenant.subdomain;
  const client = useQueryClient();
  const [memberToken, setMemberToken] = useState<string | null>(null);
  const [restored, setRestored] = useState(false);
  const [welcome, setWelcome] = useState(false);
  const [farewell, setFarewell] = useState<DeletionOutcome | null>(null);

  useEffect(() => {
    AsyncStorage.getItem(storageKey(sub))
      .then((t) => setMemberToken(t))
      .catch(() => undefined)
      .finally(() => setRestored(true));
  }, [sub]);

  const program = useQuery(loyaltyProgramQuery(sub));

  const member = useQuery({
    ...loyaltyMemberQuery(sub, memberToken),
    enabled: memberToken !== null && program.data?.enabled === true,
    refetchOnWindowFocus: true,
  });

  const store = useCallback(
    (token: string | null) => {
      setMemberToken(token);
      const op = token
        ? AsyncStorage.setItem(storageKey(sub), token)
        : AsyncStorage.removeItem(storageKey(sub));
      op.catch(() => undefined);
    },
    [sub],
  );

  // Jeton refusé par le serveur : on se déconnecte proprement.
  useEffect(() => {
    if (member.error instanceof ApiRequestError && member.error.status === 401) store(null);
  }, [member.error, store]);

  const sessionMutation = useMutation({
    mutationFn: (req: { path: 'join' | 'login'; body: unknown }) =>
      apiPost(`/v1/tenants/${sub}/loyalty/${req.path}`, req.body, loyaltySessionSchema),
    onSuccess: (session) => {
      client.setQueryData(['loyalty-me', sub, session.memberToken], session.member);
      store(session.memberToken);
    },
  });

  const value = useMemo<LoyaltyContextValue>(
    () => ({
      program: program.data,
      enabled: program.data?.enabled === true,
      memberToken: restored ? memberToken : null,
      member: memberToken ? (member.data ?? null) : null,
      memberLoading: !restored || (memberToken !== null && member.isPending),
      join: async (input) => {
        await sessionMutation.mutateAsync({ path: 'join', body: input });
      },
      login: async (email) => {
        await sessionMutation.mutateAsync({ path: 'login', body: { email } });
      },
      startCode: (channel, identifier) =>
        apiPost(
          `/v1/tenants/${sub}/loyalty/otp/start`,
          { channel, identifier },
          otpStartResponseSchema,
        ),
      verifyCode: async (input) => {
        const r = await apiPost(
          `/v1/tenants/${sub}/loyalty/otp/verify`,
          input,
          otpVerifyResponseSchema,
        );
        if ('needsName' in r) return 'needsName';
        client.setQueryData(['loyalty-me', sub, r.memberToken], r.member);
        store(r.memberToken);
        // Prénom transmis : c'est une création de compte, on propose de compléter le profil.
        if (input.name) setWelcome(true);
        return 'connected';
      },
      logout: () => {
        setWelcome(false);
        store(null);
      },
      refresh: () => void member.refetch(),
      welcome: welcome && memberToken !== null,
      finishWelcome: () => setWelcome(false),
      updateProfile: async (input) => {
        if (!memberToken) throw new ApiRequestError('unauthorized', 401);
        const updated = await apiPatch(
          `/v1/tenants/${sub}/loyalty/me`,
          input,
          loyaltyMemberSchema,
          memberToken,
        );
        client.setQueryData(['loyalty-me', sub, memberToken], updated);
      },
      deleteAccount: async () => {
        if (!memberToken) throw new ApiRequestError('unauthorized', 401);
        const outcome = await deleteAccount(
          {
            request: async () => {
              await apiSend('DELETE', `/v1/tenants/${sub}/loyalty/me`, z.null(), {
                Authorization: `Bearer ${memberToken}`,
              });
            },
            stopProximity: disableProximity,
            logout: () => {
              setWelcome(false);
              store(null);
              client.removeQueries({ queryKey: ['loyalty-me', sub] });
            },
          },
          program.data?.enabled === true && program.data.partnerErasure,
        );
        setFarewell(outcome);
      },
      farewell,
      dismissFarewell: () => setFarewell(null),
    }),
    [
      program.data,
      restored,
      memberToken,
      member,
      sessionMutation,
      store,
      sub,
      client,
      welcome,
      farewell,
    ],
  );

  return <LoyaltyContext.Provider value={value}>{children}</LoyaltyContext.Provider>;
}
