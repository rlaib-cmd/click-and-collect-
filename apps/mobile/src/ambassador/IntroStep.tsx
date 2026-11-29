import { messages } from '@splash360/i18n';
import { router } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';
import { titleStyle } from '@/components/brand';
import { PrimaryButton } from '@/components/ui';
import { displayHandle } from '@/lib/ambassador';
import { useTenant } from '@/tenant/TenantProvider';
import { ambassadorStyles } from './styles';

const t = messages.ambassador;

/** Présentation : les quatre étapes, puis « Commencer » (membre) ou « Rejoindre le club ». */
export function IntroStep({
  instagramHandle,
  bonusPoints,
  isMember,
  onStart,
}: {
  instagramHandle: string;
  bonusPoints: number;
  isMember: boolean;
  onStart: () => void;
}) {
  const { config, palette, style } = useTenant();
  const brand = config.tenant.name;
  return (
    <>
      <Text style={[ambassadorStyles.h1, titleStyle(style), { color: palette.text }]}>
        {t.title}
      </Text>
      {[
        [t.steps.ticket, t.steps.ticketHint],
        [t.steps.photo, t.steps.photoHint(brand)],
        [t.steps.tag(brand), t.steps.tagHint],
        [t.steps.bonus(bonusPoints), t.steps.bonusHint],
      ].map(([title, hint], i) => (
        <View key={title} style={[styles.howRow, { borderColor: palette.border }]}>
          <View style={[styles.howNumber, { backgroundColor: palette.surface }]}>
            <Text style={{ color: palette.accent, fontWeight: '800' }}>{i + 1}</Text>
          </View>
          <View style={{ flex: 1, gap: 4 }}>
            <Text style={[styles.howTitle, { color: palette.text }]}>{title}</Text>
            {i === 2 ? (
              <Text style={[ambassadorStyles.handle, { color: palette.accent }]}>
                {displayHandle(instagramHandle)}
              </Text>
            ) : null}
            <Text style={{ color: palette.textMuted }}>{hint}</Text>
          </View>
        </View>
      ))}
      {isMember ? (
        <PrimaryButton label={t.start} onPress={onStart} />
      ) : (
        <>
          <Text style={{ color: palette.textMuted, textAlign: 'center' }}>{t.membersOnly}</Text>
          <PrimaryButton label={t.join} onPress={() => router.navigate('/carte')} />
        </>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  howRow: {
    flexDirection: 'row',
    gap: 14,
    paddingVertical: 14,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  howNumber: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  howTitle: { fontSize: 17, fontWeight: '800' },
});
