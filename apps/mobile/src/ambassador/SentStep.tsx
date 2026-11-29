import type { AmbassadorEntryDto } from '@splash360/contracts';
import { messages } from '@splash360/i18n';
import { router } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';
import { titleStyle } from '@/components/brand';
import { PrimaryButton } from '@/components/ui';
import { stageLabel, ticketCheckLabel } from '@/lib/ambassador';
import { useTenant } from '@/tenant/TenantProvider';
import { ambassadorStyles } from './styles';
import { TicketBadge } from './TicketBadge';

const t = messages.ambassador;

/** Participation envoyée : où elle en est, et quand les points arriveront. */
export function SentStep({
  created,
  bonusPoints,
}: {
  created: AmbassadorEntryDto | null;
  bonusPoints: number;
}) {
  const { config, palette, style } = useTenant();
  const brand = config.tenant.name;
  return (
    <View style={styles.sent}>
      <Text style={[ambassadorStyles.h1, titleStyle(style), { color: palette.text }]}>
        {t.sentTitle}
      </Text>
      {created ? <TicketBadge ticketRef={created.ticketRef} /> : null}
      {created ? (
        <Text style={{ color: palette.text, fontWeight: '700', textAlign: 'center' }}>
          {stageLabel(created, brand)}
        </Text>
      ) : null}
      {created && ticketCheckLabel(created) ? (
        <Text style={{ color: palette.textMuted, textAlign: 'center' }}>
          {ticketCheckLabel(created)}
        </Text>
      ) : null}
      <Text style={{ color: palette.textMuted, textAlign: 'center' }}>
        {t.sentHint(bonusPoints)}
      </Text>
      <PrimaryButton label={t.back} onPress={() => router.replace('/')} />
    </View>
  );
}

const styles = StyleSheet.create({
  sent: { alignItems: 'center', gap: 16, paddingTop: 40 },
});
