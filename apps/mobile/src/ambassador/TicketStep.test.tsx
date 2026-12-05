import { messages } from '@splash360/i18n';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { flowStub } from '@/test/ambassador-flow';
import { TicketStep } from './TicketStep';
import type { Receipt } from './useAmbassadorFlow';

vi.mock('@/tenant/TenantProvider', async () => (await import('@/test/tenant')).tenantModule);

const t = messages.ambassador;

/** Version web (lot 30) : pas de photo du ticket, invitation à télécharger l'application. */
describe('TicketStep (ticket de l’ambassadeur, version web)', () => {
  it('invite à télécharger l’application, sans photo ni reconnaissance', () => {
    const f = flowStub();
    render(<TicketStep flow={f} />);
    expect(screen.getByText(t.appOnly('Bella'))).toBeTruthy();
    expect(screen.queryByRole('button', { name: t.photoTicket })).toBeNull();
    expect(f.takeTicketPhoto).not.toHaveBeenCalled();
  });

  it('propose le scan et la saisie du numéro et du montant', () => {
    const f = flowStub();
    render(<TicketStep flow={f} />);
    fireEvent.change(screen.getByLabelText(t.ticketLabel), { target: { value: 'A123' } });
    expect(f.setTicket).toHaveBeenCalledWith('A123');
    fireEvent.change(screen.getByLabelText(t.ticketTotalLabel), { target: { value: '12,30' } });
    expect(f.setTicketTotal).toHaveBeenCalledWith('12,30');
    expect(screen.getByText(t.manualHint)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: t.scanTicket }));
    expect(f.setScanning).toHaveBeenCalledWith(true);
    fireEvent.click(screen.getByRole('button', { name: t.next }));
    expect(f.nextFromTicket).toHaveBeenCalled();
  });

  it('ticket lu : à confirmer avant « Suivant »', () => {
    const receipt: Receipt = {
      kind: 'read',
      ticket: {
        ticketId: '6f1c1c2e-0000-4000-8000-00000000000b',
        date: '2026-11-24',
        time: null,
        totalCents: 1250,
      },
      summary: 'Ticket 6f1c1c2e… · 24/11/2026 · 12,50 €',
      confirmed: false,
    };
    const f = flowStub({ receipt });
    render(<TicketStep flow={f} />);
    expect(screen.getByText(receipt.summary)).toBeTruthy();
    expect(screen.queryByRole('button', { name: t.next })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: t.ticketReadConfirm }));
    expect(f.setReceipt).toHaveBeenCalledWith({ ...receipt, confirmed: true });
  });

  it('QR scanné : numéro affiché, nouvel essai ou saisie', () => {
    const f = flowStub({ ticketQr: 'raw', ticket: 'T-42' });
    render(<TicketStep flow={f} />);
    expect(screen.getByText(`✓ ${t.scanned('T-42')}`)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: t.scanTyped }));
    expect(f.setTicketQr).toHaveBeenCalledWith(null);
    expect(f.setTicket).toHaveBeenCalledWith('');
  });

  it('affiche l’erreur', () => {
    render(<TicketStep flow={flowStub({ error: t.invalidTotal })} />);
    expect(screen.getByText(t.invalidTotal)).toBeTruthy();
  });
});
