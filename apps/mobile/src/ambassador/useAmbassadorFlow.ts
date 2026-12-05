import {
  TICKET_PHOTO_MAX_AGE_DAYS,
  ticketRefFromQr,
  type AmbassadorEntryDto,
} from '@splash360/contracts';
import { messages } from '@splash360/i18n';
import { useCallback, useEffect, useState } from 'react';
import { ApiRequestError } from '@/api/client';
import { useAmbassador, useAmbassadorEntry, useAmbassadorProfile } from '@/api/hooks';
import {
  amountInput,
  displayHandle,
  handleForCopy,
  photoOutcome,
  ticketFields,
  ticketOutcome,
  type AmbassadorStep,
  type PhotoCheck,
  type Receipt,
} from '@/lib/ambassador';
import { useLoyalty } from '@/loyalty/LoyaltyProvider';
import { labelImage, recognizeText } from '../../modules/photo-recognition';
import { copyText, photoSupported, pickPhoto, shareStory, type Story } from './media';

const t = messages.ambassador;

export type { PhotoCheck, Receipt };

/**
 * Parcours ambassadeur (lots 15, 17, 20 et 30) : étape en cours, ticket (lu sur le téléphone,
 * scanné, ou numéro et montant tapés), photo du produit reconnue sur le téléphone, story,
 * participation enregistrée, et les actions de chaque étape. Aucune photo n'est envoyée au
 * serveur (ADR 0039) : seulement les champs lus sur le ticket et les étiquettes de la photo.
 */
export function useAmbassadorFlow() {
  const { memberToken } = useLoyalty();
  const program = useAmbassador();
  const profile = useAmbassadorProfile(memberToken);
  const entry = useAmbassadorEntry(memberToken);
  const [receipt, setReceipt] = useState<Receipt | null>(null);
  const [readingTicket, setReadingTicket] = useState(false);
  const [step, setStep] = useState<AmbassadorStep>('intro');
  const [ticket, setTicket] = useState('');
  const [ticketTotal, setTicketTotal] = useState('');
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
  const [analyzing, setAnalyzing] = useState(false);
  const [created, setCreated] = useState<AmbassadorEntryDto | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 3500);
    return () => clearTimeout(timer);
  }, [toast]);
  const instagramHandle = program.data?.enabled ? program.data.instagramHandle : '';
  const savedHandle = profile.data?.instagramHandle ?? null;
  const ticketRead = receipt?.kind === 'read' && receipt.confirmed;

  /** « Achat vérifié » : le ticket est lu sur le téléphone ; la photo ne quitte pas l'appareil. */
  const takeTicketPhoto = async () => {
    const picked = await pickPhoto();
    if (!picked) return;
    setError(null);
    setTicketQr(null);
    setReceipt(null);
    if (picked === 'denied') return setError(t.cameraDenied);
    setReadingTicket(true);
    const outcome = ticketOutcome(await recognizeText(picked.uri), new Date());
    setReadingTicket(false);
    setReceipt(outcome);
    // Ticket illisible : ce qui a pu être lu pré-remplit la saisie.
    if (outcome.kind === 'failed') {
      if (outcome.prefill.ref) setTicket(outcome.prefill.ref);
      if (outcome.prefill.totalCents !== null)
        setTicketTotal(amountInput(outcome.prefill.totalCents));
    }
  };

  const nextFromTicket = () => {
    const checked = ticketFields({ receipt, ticketQr, ticket, total: ticketTotal });
    if (!checked.ok) return setError(checked.error);
    setError(null);
    setStep(photoSupported ? 'photo' : 'story');
  };

  /** Photo du produit, reconnue sur le téléphone (étiquettes « nourriture » ou « boisson »). */
  const choosePhoto = async () => {
    const picked = await pickPhoto();
    if (!picked) return;
    if (picked === 'denied') return setError(t.cameraDenied);
    setError(null);
    setPhoto(null);
    setStory({ url: picked.uri });
    setAnalyzing(true);
    setPhoto(photoOutcome(await labelImage(picked.uri)));
    setAnalyzing(false);
  };

  /** Enregistre la participation (une seule fois pour ce parcours). */
  const register = (handle: string, then?: () => void) => {
    if (created) return then?.();
    const checked = ticketFields({ receipt, ticketQr, ticket, total: ticketTotal });
    if (!checked.ok) return setError(checked.error);
    entry.mutate(
      {
        ...checked.fields,
        instagramHandle: handle,
        ...(photo?.verdict === 'accepted' ? { photoOnDevice: { labels: [...photo.labels] } } : {}),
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
              : e instanceof ApiRequestError && e.code === 'invalid_request' && ticketRead
                ? t.ticketDateRejected(TICKET_PHOTO_MAX_AGE_DAYS)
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
    void shareStory(story, displayHandle(instagramHandle))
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
    ticketTotal,
    setTicketTotal,
    ticketQr,
    setTicketQr,
    scanning,
    setScanning,
    onScanned,
    closeScanner,
    receipt,
    setReceipt,
    readingTicket,
    takeTicketPhoto,
    nextFromTicket,
    story,
    photo,
    analyzing,
    choosePhoto,
    created,
    sending: entry.isPending,
    share,
    published,
    toast,
    error,
  };
}
