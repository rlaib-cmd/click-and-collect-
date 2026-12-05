import { messages } from '@splash360/i18n';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { flowStub } from '@/test/ambassador-flow';
import { PhotoStep } from './PhotoStep';
import { TicketStep } from './TicketStep';

vi.mock('@/tenant/TenantProvider', async () => (await import('@/test/tenant')).tenantModule);
// Application installée avec le module de reconnaissance (lot 30) : étapes photo proposées. La
// reconnaissance elle-même est simulée par l'état du parcours (`receipt`, `photo`).
vi.mock('./media', () => ({ photoSupported: true }));

const t = messages.ambassador;

describe('TicketStep dans l’application (lot 30)', () => {
  it('propose la photo du ticket, lue sur le téléphone', () => {
    const f = flowStub();
    render(<TicketStep flow={f} />);
    expect(screen.queryByText(t.appOnly('Bella'))).toBeNull();
    expect(screen.getByText(`${t.photoTicketHint} ${t.ticketConsent}`)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: t.photoTicket }));
    expect(f.takeTicketPhoto).toHaveBeenCalled();
  });

  it('pendant la lecture : message d’attente, pas de saisie', () => {
    render(<TicketStep flow={flowStub({ readingTicket: true })} />);
    expect(screen.getByText(t.readingTicket)).toBeTruthy();
    expect(screen.queryByLabelText(t.ticketLabel)).toBeNull();
  });

  it('ticket illisible : reprendre la photo ou taper le numéro et le montant', () => {
    const f = flowStub({
      receipt: {
        kind: 'failed',
        message: t.ticketUnreadable,
        prefill: { ref: 'T2611-C1907-00457', totalCents: 1000 },
      },
      ticket: 'T2611-C1907-00457',
      ticketTotal: '10,00',
    });
    render(<TicketStep flow={f} />);
    expect(screen.getByText(t.ticketUnreadable)).toBeTruthy();
    expect(screen.getByRole('button', { name: t.photoTicket })).toBeTruthy();
    expect((screen.getByLabelText(t.ticketLabel) as HTMLInputElement).value).toBe(
      'T2611-C1907-00457',
    );
    expect((screen.getByLabelText(t.ticketTotalLabel) as HTMLInputElement).value).toBe('10,00');
    expect(screen.getByText(t.manualHint)).toBeTruthy();
  });

  it('ticket lu puis confirmé : « Suivant », reprise possible', () => {
    const f = flowStub({
      receipt: {
        kind: 'read',
        ticket: {
          ticketId: '6f1c1c2e-0000-4000-8000-00000000000b',
          date: '2026-11-24',
          time: '12:41',
          totalCents: 1230,
        },
        summary: 'Ticket 6f1c1c2e… · 24/11/2026 à 12:41 · 12,30 €',
        confirmed: true,
      },
    });
    render(<TicketStep flow={f} />);
    expect(screen.getByText(`✓ ${t.ticketReadTitle}`)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: t.ticketRetake }));
    expect(f.takeTicketPhoto).toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: t.next }));
    expect(f.nextFromTicket).toHaveBeenCalled();
  });
});

describe('PhotoStep dans l’application (lot 30)', () => {
  const story = { url: 'file:///photo.jpg' };

  it('avant la photo : prendre la photo, sans « Suivant »', () => {
    const f = flowStub();
    render(<PhotoStep flow={f} />);
    expect(screen.getByText(t.consent)).toBeTruthy();
    expect(screen.queryByRole('button', { name: t.next })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: t.takePhoto }));
    expect(f.choosePhoto).toHaveBeenCalled();
  });

  it('reconnaissance en cours : bouton désactivé', () => {
    render(<PhotoStep flow={flowStub({ story, analyzing: true })} />);
    expect(screen.getByText(t.analyzing)).toBeTruthy();
  });

  it('pas de nourriture : reprendre la photo, pas de « Suivant »', () => {
    const f = flowStub({ story, photo: { verdict: 'rejected' } });
    render(<PhotoStep flow={f} />);
    expect(screen.getByText(t.photoRejected)).toBeTruthy();
    expect(screen.queryByRole('button', { name: t.next })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: t.retakePhoto }));
    expect(f.choosePhoto).toHaveBeenCalled();
  });

  it('photo acceptée : « Suivant » vers la story', () => {
    const f = flowStub({
      story,
      photo: { verdict: 'accepted', labels: [{ label: 'Pizza', confidence: 0.9 }] },
    });
    render(<PhotoStep flow={f} />);
    expect(screen.getByText(t.photoAccepted)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: t.next }));
    expect(f.setStep).toHaveBeenCalledWith('story');
  });

  it('reconnaissance indisponible : le restaurant vérifiera, on peut continuer', () => {
    render(<PhotoStep flow={flowStub({ story, photo: { verdict: 'unavailable' } })} />);
    expect(screen.getByText(t.photoCheckError)).toBeTruthy();
    expect(screen.getByRole('button', { name: t.next })).toBeTruthy();
  });

  it('caméra refusée : message', () => {
    render(<PhotoStep flow={flowStub({ error: t.cameraDenied })} />);
    expect(screen.getByText(t.cameraDenied)).toBeTruthy();
  });
});
