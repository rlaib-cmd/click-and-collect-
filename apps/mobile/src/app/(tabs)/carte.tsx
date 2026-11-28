import { nextReward } from '@splash360/core';
import { messages } from '@splash360/i18n';
import { router } from 'expo-router';
import { useState } from 'react';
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
import { QR_MAX, fitQrSize } from '@/lib/fit';
import { usablePoints } from '@/loyalty/points';
import { useTenant } from '@/tenant/TenantProvider';

const t = messages.loyalty;
const q = messages.qr;

/** Ma carte : QR code à scanner en caisse, ou adhésion au club. */
export default function CardScreen() {
  const { palette, style } = useTenant();
  const { program, member, memberLoading, welcome, finishWelcome } = useLoyalty();
  const insets = useSafeAreaInsets();
  // Tout l'écran du membre tient sans défilement : le QR code prend la hauteur restante.
  const [viewHeight, setViewHeight] = useState(0);
  const [qrSize, setQrSize] = useState(QR_MAX);
  const refit = (contentHeight: number) => {
    const next = fitQrSize(viewHeight, contentHeight - qrSize);
    if (viewHeight > 0 && Math.abs(next - qrSize) >= 2) setQrSize(next);
  };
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
      contentContainerStyle={[
        styles.content,
        member ? styles.contentCompact : null,
        { paddingTop: insets.top + space.xs },
      ]}
      keyboardShouldPersistTaps="handled"
      onLayout={(e) => setViewHeight(e.nativeEvent.layout.height)}
      onContentSizeChange={(_w, h) => (member && !welcome ? refit(h) : undefined)}
    >
      {member && welcome ? (
        <ProfileForm welcome onDone={finishWelcome} />
      ) : member ? (
        <>
          <ScreenTitle compact>{q.title}</ScreenTitle>
          <Ticket
            compact
            stub={
              <Text style={styles.memberLine} numberOfLines={1}>
                <Text style={[styles.member, strongText(style), { color: palette.text }]}>
                  {member.name}
                </Text>
                <Text style={[styles.code, { color: palette.textMuted }]} selectable>
                  {`  ·  ${member.cardCode}`}
                </Text>
              </Text>
            }
          >
            <TenantLogo size={26} wide />
            <View style={styles.qrBox} accessibilityLabel={t.cardCode(member.cardCode)} accessible>
              <QRCode
                value={member.cardCode}
                size={qrSize}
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
  contentCompact: { gap: space.md, paddingBottom: space.md },
  memberLine: { textAlign: 'center' },
  code: { fontSize: 13 },
  content: {
    padding: space.lg,
    gap: space.lg,
    maxWidth: 480,
    width: '100%',
    alignSelf: 'center',
    paddingBottom: space.xxl,
  },
  // Marge blanche autour du QR code (zone de silence) pour la lecture en caisse.
  qrBox: { backgroundColor: '#FFFFFF', padding: 8, borderRadius: radius.sm },
  hint: { fontSize: 14, fontWeight: '600', textAlign: 'center' },
  member: { fontSize: 15 },
  balance: {
    borderRadius: radius.lg,
    alignItems: 'center',
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
    gap: space.xs,
  },
  points: { fontSize: 48, lineHeight: 56, textAlign: 'center' },
  next: { fontSize: 14, fontWeight: '600', textAlign: 'center' },
  gifts: {
    marginTop: space.xs,
    minHeight: 44,
    paddingHorizontal: space.lg,
    borderWidth: 2,
    borderRadius: radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  giftsText: { fontSize: 15, lineHeight: 20 },
});
