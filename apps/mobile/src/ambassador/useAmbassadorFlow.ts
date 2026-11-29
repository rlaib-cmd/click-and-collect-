import {
  TICKET_PHOTO_MAX_AGE_DAYS,
  ticketRefFromQr,
  ticketRefSchema,
  type AmbassadorEntryDto,
} from '@splash360/contracts';
import { messages } from '@splash360/i18n';
import { useCallback, useEffect, useState } from 'react';
import { ApiRequestError } from '@/api/client';
import {
  useAmbassador,
  useAmbassadorEntry,
  useAmbassadorProfile,
  usePhotoCheck,
  useTicketPhoto,
} from '@/api/hooks';
import {
  displayHandle,
  handleForCopy,
  ticketReadSummary,
  type AmbassadorStep,
} from '@/lib/ambassador';
import { useLoyalty } from '@/loyalty/LoyaltyProvider';
import { useTenant } from '@/tenant/TenantProvider';
import {
  composeStory,
  copyText,
  photoForCheck,
  photoSupported,
  pickPhoto,
  shareStory,
  type Story,
} from './media';

const t = messages.ambassador;

/** Résultat de l'analyse de la photo : verdict signé par le serveur, ou analyse impossible. */
export type PhotoCheck =
  | { readonly verdict: 'accepted' | 'rejected' | 'doubtful'; readonly token: string }
  | { readonly verdict: 'error' };

/**
 * Ticket photographié (lot 20) : données lues par l'IA, signées par le serveur, à confirmer par
 * le client ; ou lecture impossible (il tape alors le numéro).
 */
export type Receipt =
  | {
      readonly kind: 'read';
      readonly summary: string;
      readonly token: string;
      readonly confirmed: boolean;
    }
  | { readonly kind: 'failed'; readonly message: string };

/**
 * Parcours ambassadeur (lots 15, 17 et 20) : étape en cours, ticket (saisi, scanné ou
 * photographié), photo du produit et son analyse, story, participation enregistrée, et les
 * actions de chaque étape. Les actions ne servent qu'une fois le programme chargé et actif.
 */
export function useAmbassadorFlow() {
  const { config, palette } = useTenant();
  const { memberToken } = useLoyalty();
  const program = useAmbassador();
  const profile = useAmbassadorProfile(memberToken);
  const entry = useAmbassadorEntry(memberToken);
  const check = usePhotoCheck(memberToken);
  const ticketPhoto = useTicketPhoto(memberToken);
  const [receipt, setReceipt] = useState<Receipt | null>(null);
  const [step, setStep] = useState<AmbassadorStep>('intro');
  const [ticket, setTicket] = useState('');
  // Contenu brut du QR scanné (envoyé au serveur seulement, qui en déduit lui-même le ticket).
  const [ticketQr, setTicketQr] = useState<string | null>(null);
  const [scanning, setScanning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const onScanned = useCallback((raw: string) => {
    setScanning(false);
    setReceipt(null);
    setTicketQr(raw.trim());
    setTicket(ticketRefFromQr(raw));
    setError(null);
  }, []);
  const closeScanner = useCallback(() => setScanning(false), []);
  const [story, setStory] = useState<Story | null>(null);
  const [photo, setPhoto] = useState<PhotoCheck | null>(null);
  const [created, setCreated] = useState<AmbassadorEntryDto | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 3500);
    return () => clearTimeout(timer);
  }, [toast]);
  const brand = config.tenant.name;
  const instagramHandle = program.data?.enabled ? program.data.instagramHandle : '';
  const savedHandle = profile.data?.instagramHandle ?? null;
  const receiptToken = receipt?.kind === 'read' && receipt.confirmed ? receipt.token : null;

  /** « Achat vérifié » : le ticket est lu par le serveur (copie réduite, jamais conservée). */
  const takeTicketPhoto = async () => {
    const file = await pickPhoto();
    if (!file) return;
    setError(null);
    setTicketQr(null);
    setReceipt(null);
    const sample = await photoForCheck(file).catch(() => null);
    if (!sample) return setReceipt({ kind: 'failed', message: t.ticketPhotoError });
    ticketPhoto.mutate(sample, {
      onSuccess: (r) => {
        const summary = ticketReadSummary(r);
        setReceipt(
          summary && r.token
            ? { kind: 'read', summary, token: r.token, confirmed: false }
            : { kind: 'failed', message: t.ticketUnreadable },
        );
      },
      onError: (e) =>
        setReceipt({
          kind: 'failed',
          message:
            e instanceof ApiRequestError && e.code === 'invalid_request'
              ? t.ticketDateRejected(TICKET_PHOTO_MAX_AGE_DAYS)
              : t.ticketPhotoError,
        }),
    });
  };

  const nextFromTicket = () => {
    if (receiptToken) {
      setError(null);
      return setStep(photoSupported ? 'photo' : 'story');
    }
    const parsed = ticketRefSchema.safeParse(ticket);
    if (!parsed.success) return setError(t.invalidTicket);
    setError(null);
    setStep(photoSupported ? 'photo' : 'story');
  };

  const choosePhoto = async () => {
    const file = await pickPhoto();
    if (!file) return;
    setPhoto(null);
    setStory(
      await composeStory(file, {
        brand,
        primary: palette.primary,
        onPrimary: palette.onPrimary,
        background: palette.background,
        handle: displayHandle(instagramHandle),
      }),
    );
    // Analyse : une copie réduite part au serveur, qui ne la garde pas.
    const sample = await photoForCheck(file).catch(() => null);
    if (!sample) return setPhoto({ verdict: 'error' });
    check.mutate(sample, {
      onSuccess: (r) => setPhoto({ verdict: r.verdict, token: r.token }),
      onError: () => setPhoto({ verdict: 'error' }),
    });
  };

  /** Enregistre la participation (une seule fois pour ce parcours). */
  const register = (handle: string, then?: () => void) => {
    if (created) return then?.();
    entry.mutate(
      {
        ...(receiptToken
          ? { ticketPhoto: receiptToken }
          : { ticketRef: ticket, ...(ticketQr ? { ticketQr } : {}) }),
        instagramHandle: handle,
        ...(photo && photo.verdict !== 'error' ? { photoCheck: photo.token } : {}),
      },
      {
        onSuccess: (e) => {
          setCreated(e);
          then?.();
        },
        onError: (e) =>
          setError(
            e instanceof ApiRequestError && e.code === 'conflict'
              ? t.ticketUsed
              : e instanceof ApiRequestError && e.code === 'invalid_request' && receiptToken
                ? t.ticketPhotoExpired
                : t.error,
          ),
      },
    );
  };

  /** Bouton principal : copie le compte (sans « @ »), ouvre le partage, enregistre la participation. */
  const share = () => {
    if (!savedHandle) return setError(t.instagramMissing);
    setError(null);
    void copyText(handleForCopy(instagramHandle)).then((ok) => {
      if (ok) setToast(t.nameCopied);
    });
    void shareStory(story, `${config.tenant.subdomain}-story.jpg`, displayHandle(instagramHandle))
      .then((r) => {
        if (r === 'downloaded') setToast(t.imageSaved);
      })
      .catch(() => undefined);
    register(savedHandle);
  };

  const published = () => {
    if (!savedHandle) return setError(t.instagramMissing);
    setError(null);
    register(savedHandle, () => setStep('sent'));
  };

  return {
    program,
    memberToken,
    step,
    setStep,
    ticket,
    setTicket,
    ticketQr,
    setTicketQr,
    scanning,
    setScanning,
    onScanned,
    closeScanner,
    receipt,
    setReceipt,
    readingTicket: ticketPhoto.isPending,
    takeTicketPhoto,
    nextFromTicket,
    story,
    photo,
    analyzing: check.isPending,
    choosePhoto,
    created,
    sending: entry.isPending,
    share,
    published,
    toast,
    error,
  };
}
