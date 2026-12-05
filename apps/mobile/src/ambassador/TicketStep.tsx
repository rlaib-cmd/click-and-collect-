import { messages } from '@splash360/i18n';
import { Pressable, Text, TextInput, View } from 'react-native';
import { titleStyle } from '@/components/brand';
import { PrimaryButton } from '@/components/ui';
import { useTenant } from '@/tenant/TenantProvider';
import { photoSupported } from './media';
import { ambassadorStyles } from './styles';
import { TicketScanner } from './TicketScanner';
import type { useAmbassadorFlow } from './useAmbassadorFlow';

const t = messages.ambassador;

type Flow = ReturnType<typeof useAmbassadorFlow>;

/**
 * Étape « ticket » : photo du ticket lue sur le téléphone (à confirmer), QR scanné, ou numéro et
 * montant tapés (vérifiés par le restaurant) ; puis « Suivant ». Sur le web, la photo est
 * remplacée par l'invitation à télécharger l'application (lot 30, ADR 0039).
 */
export function TicketStep({
  flow,
}: {
  flow: Pick<
    Flow,
    | 'scanning'
    | 'setScanning'
    | 'onScanned'
    | 'closeScanner'
    | 'readingTicket'
    | 'receipt'
    | 'setReceipt'
    | 'takeTicketPhoto'
    | 'ticket'
    | 'setTicket'
    | 'ticketTotal'
    | 'setTicketTotal'
    | 'ticketQr'
    | 'setTicketQr'
    | 'error'
    | 'nextFromTicket'
  >;
}) {
  const { config, palette, style } = useTenant();
  const { receipt, ticket } = flow;
  return (
    <>
      <Text style={[ambassadorStyles.h1, titleStyle(style), { color: palette.text }]}>
        {t.steps.ticket}
      </Text>
      <Text style={{ color: palette.textMuted }}>{t.steps.ticketHint}</Text>
      {flow.scanning ? (
        <TicketScanner onRead={flow.onScanned} onClose={flow.closeScanner} />
      ) : flow.readingTicket ? (
        <Text accessibilityLiveRegion="polite" style={{ color: palette.textMuted }}>
          {t.readingTicket}
        </Text>
      ) : receipt?.kind === 'read' ? (
        <View style={[ambassadorStyles.scanned, { borderColor: palette.primary }]}>
          <Text style={{ color: palette.text, fontWeight: '800' }} accessibilityRole="text">
            {receipt.confirmed ? '✓ ' : ''}
            {t.ticketReadTitle}
          </Text>
          <Text style={{ color: palette.text }}>{receipt.summary}</Text>
          {!receipt.confirmed ? (
            <PrimaryButton
              label={t.ticketReadConfirm}
              onPress={() => flow.setReceipt({ ...receipt, confirmed: true })}
            />
          ) : null}
          <LinkButton label={t.ticketRetake} onPress={() => void flow.takeTicketPhoto()} />
          <LinkButton label={t.scanTyped} onPress={() => flow.setReceipt(null)} />
        </View>
      ) : flow.ticketQr ? (
        <View style={[ambassadorStyles.scanned, { borderColor: palette.primary }]}>
          <Text style={{ color: palette.text, fontWeight: '800' }} accessibilityRole="text">
            ✓ {t.scanned(ticket)}
          </Text>
          <LinkButton label={t.scanRetry} onPress={() => flow.setScanning(true)} />
          <LinkButton
            label={t.scanTyped}
            onPress={() => {
              flow.setTicketQr(null);
              flow.setTicket('');
            }}
          />
        </View>
      ) : (
        <>
          {photoSupported ? (
            <>
              <PrimaryButton label={t.photoTicket} onPress={() => void flow.takeTicketPhoto()} />
              <Text style={{ color: palette.textMuted, fontSize: 13 }}>
                {t.photoTicketHint} {t.ticketConsent}
              </Text>
              {receipt?.kind === 'failed' ? (
                <Text accessibilityLiveRegion="polite" style={{ color: palette.accent }}>
                  {receipt.message}
                </Text>
              ) : null}
            </>
          ) : (
            <Text accessibilityRole="text" style={{ color: palette.text, fontWeight: '700' }}>
              {t.appOnly(config.tenant.name)}
            </Text>
          )}
          <PrimaryButton label={t.scanTicket} onPress={() => flow.setScanning(true)} />
          <Text style={{ color: palette.textMuted, textAlign: 'center' }}>{t.orType}</Text>
          <Text style={{ color: palette.text, fontWeight: '700' }}>{t.ticketLabel}</Text>
          <TextInput
            value={ticket}
            onChangeText={flow.setTicket}
            placeholder={t.ticketPlaceholder}
            placeholderTextColor={palette.textMuted}
            autoCapitalize="characters"
            accessibilityLabel={t.ticketLabel}
            style={[ambassadorStyles.input, { borderColor: palette.border, color: palette.text }]}
          />
          <Text style={{ color: palette.textMuted, fontSize: 13 }}>{t.ticketNumberHint}</Text>
          <Text style={{ color: palette.text, fontWeight: '700' }}>{t.ticketTotalLabel}</Text>
          <TextInput
            value={flow.ticketTotal}
            onChangeText={flow.setTicketTotal}
            placeholder={t.ticketTotalPlaceholder}
            placeholderTextColor={palette.textMuted}
            keyboardType="decimal-pad"
            accessibilityLabel={t.ticketTotalLabel}
            style={[ambassadorStyles.input, { borderColor: palette.border, color: palette.text }]}
          />
          <Text style={{ color: palette.textMuted, fontSize: 13 }}>{t.manualHint}</Text>
        </>
      )}
      {flow.error ? <Text style={{ color: palette.accent }}>{flow.error}</Text> : null}
      {receipt?.kind === 'read' && !receipt.confirmed ? null : (
        <PrimaryButton label={t.next} onPress={flow.nextFromTicket} />
      )}
    </>
  );
}

/** Lien d'action en texte (« Reprendre la photo », « Saisir le numéro »…). */
export function LinkButton({ label, onPress }: { label: string; onPress: () => void }) {
  const { palette } = useTenant();
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={ambassadorStyles.link}>
      <Text style={{ color: palette.accent, fontWeight: '700' }}>{label}</Text>
    </Pressable>
  );
}
