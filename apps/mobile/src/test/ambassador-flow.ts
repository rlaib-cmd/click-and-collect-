import { vi } from 'vitest';
import type { PhotoCheck, Receipt } from '@/lib/ambassador';
import type { Story } from '@/ambassador/media';

/**
 * Parcours ambassadeur simulé (lot 30) pour les tests des étapes : valeurs par défaut d'un
 * parcours vierge, actions espionnées ; `patch` remplace ce qui intéresse le test.
 */
export function flowStub(
  patch: Partial<{
    scanning: boolean;
    readingTicket: boolean;
    receipt: Receipt | null;
    ticket: string;
    ticketTotal: string;
    ticketQr: string | null;
    error: string | null;
    story: Story | null;
    photo: PhotoCheck | null;
    analyzing: boolean;
  }> = {},
) {
  return {
    scanning: false,
    setScanning: vi.fn(),
    onScanned: vi.fn(),
    closeScanner: vi.fn(),
    readingTicket: false,
    receipt: null,
    setReceipt: vi.fn(),
    takeTicketPhoto: vi.fn(() => Promise.resolve()),
    ticket: '',
    setTicket: vi.fn(),
    ticketTotal: '',
    setTicketTotal: vi.fn(),
    ticketQr: null,
    setTicketQr: vi.fn(),
    error: null,
    nextFromTicket: vi.fn(),
    story: null,
    photo: null,
    analyzing: false,
    choosePhoto: vi.fn(() => Promise.resolve()),
    setStep: vi.fn(),
    ...patch,
  };
}
