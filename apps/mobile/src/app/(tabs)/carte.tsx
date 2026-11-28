import { nextReward } from '@splash360/core';
import { messages } from '@splash360/i18n';
import { router } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import QRCode from 'react-native-qrcode-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { JoinForm } from '@/components/JoinForm';
import { ProfileForm } from '@/components/ProfileForm';
import { TenantLogo } from '@/components/TenantLogo';
import {
  Loading,
  ScreenTitle,
  Ticket,
  displayText,
  pageBackground,
  radius,
  space,
  strongText,
} from '@/components/ui';
import { useLoyalty } from '@/loyalty/LoyaltyProvider';
import { usablePoints } from '@/loyalty/points';
import { useTenant } from '@/tenant/TenantProvider';

const t = messages.loyalty;
const q = messages.qr;

/** Ma carte : QR code à scanner en caisse, ou adhésion au club. */
export default function CardScreen() {
  const { palette, style } = useTenant();
  const { program, member, memberLoading, welcome, finishWelcome } = useLoyalty();
  const insets = useSafeAreaInsets();
  if (!program || memberLoading) return <Loading />;
  if (!program.enabled) {
    return (
      <View style={[styles.center, { backgroundColor: palette.background }]}>
        <Text style={{ color: palette.text }}>{t.noClub}</Text>
      </View>
    );
  }
  const next = member ? nextReward(program.rewards, usablePoints(member)) : null;
  return (
    <ScrollView
      style={{ backgroundColor: member ? pageBackground(palette) : palette.background }}
      contentContainerStyle={[styles.content, { paddingTop: insets.top + space.xs }]}
      keyboardShouldPersistTaps="handled"
    >
      {member && welcome ? (
        <ProfileForm welcome onDone={finishWelcome} />
      ) : member ? (
        <>
          <ScreenTitle>{q.title}</ScreenTitle>
          <Ticket
            stub={
              <>
                <Text style={[styles.member, strongText(style), { color: palette.text }]}>
                  {member.name}
                </Text>
                <Text style={{ color: palette.textMuted, fontSize: 13 }} selectable>
                  {member.cardCode}
                </Text>
              </>
            }
          >
            <TenantLogo size={40} wide />
            <View style={styles.qrBox} accessibilityLabel={t.cardCode(member.cardCode)} accessible>
              <QRCode
                value={member.cardCode}
                size={210}
                backgroundColor="#FFFFFF"
                color="#000000"
              />
            </View>
            <Text style={[styles.hint, { color: palette.text }]}>{q.hint}</Text>
          </Ticket>

          <View style={[styles.balance, { backgroundColor: palette.text }]}>
            <Text style={[styles.points, displayText(style), { color: palette.background }]}>
              {q.points(member.points)}
            </Text>
            <Text style={[styles.next, { color: palette.background }]}>
              {next ? q.nextGift(next.reward.name, next.reward.costPoints) : t.allUnlocked}
            </Text>
            <Pressable
              accessibilityRole="link"
              onPress={() => router.navigate('/avantages')}
              style={({ pressed }) => [
                styles.gifts,
                { borderColor: palette.background, opacity: pressed ? 0.7 : 1 },
              ]}
            >
              <Text style={[styles.giftsText, strongText(style), { color: palette.background }]}>
                {q.seeGifts}
              </Text>
            </Pressable>
          </View>
        </>
      ) : (
        <JoinForm />
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  content: {
    padding: space.lg,
    gap: space.lg,
    maxWidth: 480,
    width: '100%',
    alignSelf: 'center',
    paddingBottom: space.xxl,
  },
  qrBox: { backgroundColor: '#FFFFFF', padding: 10, borderRadius: radius.sm },
  hint: { fontSize: 16, fontWeight: '600', textAlign: 'center' },
  member: { fontSize: 18, lineHeight: 24 },
  balance: {
    borderRadius: radius.lg,
    alignItems: 'center',
    paddingHorizontal: space.xl,
    paddingVertical: space.xl,
    gap: space.sm,
  },
  points: { fontSize: 56, lineHeight: 70, textAlign: 'center' },
  next: { fontSize: 16, fontWeight: '600', textAlign: 'center' },
  gifts: {
    marginTop: space.sm,
    minHeight: 48,
    paddingHorizontal: space.xl,
    borderWidth: 2,
    borderRadius: radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  giftsText: { fontSize: 16, lineHeight: 21 },
});
