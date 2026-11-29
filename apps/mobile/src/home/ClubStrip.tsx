import { messages } from '@splash360/i18n';
import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Icon } from '@/components/icons';
import { onInk, space } from '@/components/ui';
import { useLoyalty } from '@/loyalty/LoyaltyProvider';
import { useTenant } from '@/tenant/TenantProvider';

const h = messages.home;

/**
 * Bandeau sombre du club sous l'en-tête : membre → club, points, « Salut … › » (Ma carte) ;
 * visiteur → « Rejoins le club · N points offerts › » (adhésion, dans Ma carte).
 */
export function ClubStrip({ welcomePoints }: { welcomePoints: number }) {
  const { config, palette } = useTenant();
  const { member } = useLoyalty();
  const accent = onInk(palette);
  const ink = palette.background;
  const open = () => router.navigate('/carte');
  if (!member) {
    const label = h.joinClub(welcomePoints);
    return (
      <Pressable
        accessibilityRole="link"
        accessibilityLabel={label}
        onPress={open}
        style={[styles.strip, { backgroundColor: palette.text }]}
      >
        <Icon name="star" color={accent} size={18} />
        <Text style={[styles.stripText, styles.flex, { color: ink }]} numberOfLines={1}>
          {label}
        </Text>
        <Icon name="chevron" color={ink} size={16} />
      </Pressable>
    );
  }
  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={h.openCard(member.name, member.points)}
      onPress={open}
      style={[styles.strip, { backgroundColor: palette.text }]}
    >
      <Text style={[styles.stripClub, styles.flex, { color: ink }]} numberOfLines={1}>
        {h.club(config.tenant.name)}
      </Text>
      <View style={styles.stripPoints}>
        <Icon name="star" color={accent} size={16} />
        <Text style={[styles.stripText, { color: accent }]}>{h.memberPoints(member.points)}</Text>
      </View>
      <View style={styles.stripHello}>
        <Text style={[styles.stripText, { color: ink }]} numberOfLines={1}>
          {h.hello(member.name)}
        </Text>
        <Icon name="chevron" color={ink} size={16} />
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  strip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingHorizontal: space.lg,
    minHeight: 44,
  },
  stripClub: { fontSize: 14, fontWeight: '800' },
  stripText: { fontSize: 14, fontWeight: '700' },
  stripPoints: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  stripHello: { flexDirection: 'row', alignItems: 'center', gap: 2, flexShrink: 1 },
});
