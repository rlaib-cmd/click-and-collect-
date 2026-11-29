import { messages } from '@splash360/i18n';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { TicketStep } from './TicketStep';
import type { Receipt } from './useAmbassadorFlow';

vi.mock('@/tenant/TenantProvider', async () => (await import('@/test/tenant')).tenantModule);

const t = messages.ambassador;

function flow(patch: Partial<Parameters<typeof TicketStep>[0]['flow']> = {}) {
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
    ticketQr: null,
    setTicketQr: vi.fn(),
    error: null,
    nextFromTicket: vi.fn(),
    ...patch,
  };
}

describe('TicketStep (ticket de l’ambassadeur)', () => {
  it('propose la photo du ticket, le scan et la saisie du numéro', () => {
    const f = flow();
    render(<TicketStep flow={f} />);
    fireEvent.change(screen.getByLabelText(t.ticketLabel), { target: { value: 'A123' } });
    expect(f.setTicket).toHaveBeenCalledWith('A123');
    fireEvent.click(screen.getByRole('button', { name: t.scanTicket }));
    expect(f.setScanning).toHaveBeenCalledWith(true);
    fireEvent.click(screen.getByRole('button', { name: t.next }));
    expect(f.nextFromTicket).toHaveBeenCalled();
  });

  it('ticket lu par le serveur : à confirmer avant « Suivant »', () => {
    const receipt: Receipt = {
      kind: 'read',
      summary: 'Bella · 12,50 €',
      token: 'tok',
      confirmed: false,
    };
    const f = flow({ receipt });
    render(<TicketStep flow={f} />);
    expect(screen.getByText('Bella · 12,50 €')).toBeTruthy();
    expect(screen.queryByRole('button', { name: t.next })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: t.ticketReadConfirm }));
    expect(f.setReceipt).toHaveBeenCalledWith({ ...receipt, confirmed: true });
  });

  it('QR scanné : numéro affiché, nouvel essai ou saisie', () => {
    const f = flow({ ticketQr: 'raw', ticket: 'T-42' });
    render(<TicketStep flow={f} />);
    expect(screen.getByText(`✓ ${t.scanned('T-42')}`)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: t.scanTyped }));
    expect(f.setTicketQr).toHaveBeenCalledWith(null);
    expect(f.setTicket).toHaveBeenCalledWith('');
  });

  it('affiche l’erreur', () => {
    render(<TicketStep flow={flow({ error: t.invalidTicket })} />);
    expect(screen.getByText(t.invalidTicket)).toBeTruthy();
  });
});
