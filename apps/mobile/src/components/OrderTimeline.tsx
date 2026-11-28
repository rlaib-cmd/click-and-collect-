import type { OrderTracking } from '@splash360/contracts';
import { messages } from '@splash360/i18n';
import { StyleSheet, Text, View } from 'react-native';
import { formatTime } from '@/lib/dates';
import { trackingView } from '@/lib/tracking';
import { useTenant } from '@/tenant/TenantProvider';
import { Icon } from './icons';
import { Card, onInk, space, strongText } from './ui';

const t = messages.order.timeline;

/**
 * Frise verticale du suivi : étapes franchies cochées, étape en cours en évidence (« En cours »),
 * heure de chaque étape ; commande annulée signalée en tête. Le suivi se rafraîchit seul
 * (`useOrderTracking`).
 */
export function OrderTimeline({
  order,
  timeZone,
}: {
  order: Pick<OrderTracking, 'mode' | 'status' | 'history'>;
  timeZone: string;
}) {
  const { palette, style } = useTenant();
  const view = trackingView(order);
  return (
    <Card style={styles.card}>
      <View style={styles.head}>
        <Text
          style={[styles.title, strongText(style), { color: palette.text }]}
          accessibilityRole="header"
        >
          {t.title}
        </Text>
        {!view.cancelled && order.status !== 'completed' ? (
          <Text style={[styles.live, { color: palette.textMuted }]}>{t.live}</Text>
        ) : null}
      </View>
      {view.cancelled ? (
        <View
          style={[styles.cancelled, { backgroundColor: palette.text }]}
          accessibilityRole="alert"
        >
          <Text style={[styles.cancelledTitle, { color: onInk(palette) }]}>{t.cancelled}</Text>
          <Text style={{ color: palette.background }}>{t.cancelledHint}</Text>
        </View>
      ) : null}
      <View accessibilityRole="progressbar" accessibilityLiveRegion="polite">
        {view.steps.map((s, i) => {
          const last = i === view.steps.length - 1;
          const done = s.state === 'done';
          const current = s.state === 'current' && !view.cancelled;
          const nextReached = view.steps[i + 1]?.state !== 'todo';
          return (
            <View key={s.key} style={styles.step}>
              <View style={styles.rail}>
                <View
                  style={[
                    styles.dot,
                    done
                      ? { backgroundColor: palette.text, borderColor: palette.text }
                      : current
                        ? { backgroundColor: palette.primary, borderColor: palette.text }
                        : { backgroundColor: palette.background, borderColor: palette.border },
                  ]}
                >
                  {done ? <Icon name="check" color={palette.background} size={14} /> : null}
                </View>
                {!last ? (
                  <View
                    style={[
                      styles.line,
                      { backgroundColor: done && nextReached ? palette.text : palette.border },
                    ]}
                  />
                ) : null}
              </View>
              <View style={styles.stepText}>
                <Text
                  style={[
                    styles.label,
                    current ? strongText(style) : null,
                    {
                      color: s.state === 'todo' ? palette.textMuted : palette.text,
                      fontWeight: current ? '800' : done ? '600' : '400',
                    },
                  ]}
                >
                  {s.label}
                </Text>
                {current ? (
                  <View style={[styles.now, { backgroundColor: palette.primary }]}>
                    <Text style={[styles.nowText, { color: palette.onPrimary }]}>{t.now}</Text>
                  </View>
                ) : null}
                {s.at ? (
                  <Text style={[styles.time, { color: palette.textMuted }]}>
                    {formatTime(s.at, timeZone)}
                  </Text>
                ) : null}
              </View>
            </View>
          );
        })}
      </View>
    </Card>
  );
}

/** Frise horizontale compacte (ticket de l'onglet Commandes). */
export function OrderProgress({
  order,
}: {
  order: Pick<OrderTracking, 'mode' | 'status' | 'history'>;
}) {
  const { palette } = useTenant();
  const view = trackingView(order);
  if (view.cancelled || view.awaitingPayment) return null;
  return (
    <View
      style={styles.progress}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      {view.steps.map((s) => (
        <View
          key={s.key}
          style={[
            styles.segment,
            {
              backgroundColor:
                s.state === 'done'
                  ? palette.text
                  : s.state === 'current'
                    ? palette.primary
                    : palette.border,
            },
          ]}
        />
      ))}
    </View>
  );
}

const DOT = 24;

const styles = StyleSheet.create({
  card: { padding: space.lg, gap: space.md },
  head: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' },
  title: { fontSize: 18 },
  live: { fontSize: 12 },
  cancelled: { borderRadius: 12, padding: space.md, gap: 2 },
  cancelledTitle: { fontWeight: '800', fontSize: 16 },
  step: { flexDirection: 'row', gap: space.md },
  rail: { alignItems: 'center', width: DOT },
  dot: {
    width: DOT,
    height: DOT,
    borderRadius: DOT / 2,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  line: { width: 2, flex: 1, minHeight: 18 },
  stepText: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: space.sm,
    minHeight: DOT,
    paddingBottom: space.md,
  },
  label: { fontSize: 15 },
  now: { borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2 },
  nowText: { fontSize: 11, fontWeight: '800' },
  time: { marginLeft: 'auto', fontSize: 13 },
  progress: { flexDirection: 'row', gap: 4, alignSelf: 'stretch', marginTop: space.xs },
  segment: { flex: 1, height: 6, borderRadius: 3 },
});
