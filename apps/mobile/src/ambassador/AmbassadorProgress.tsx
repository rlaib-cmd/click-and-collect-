import { messages } from '@splash360/i18n';
import { StyleSheet, Text, View } from 'react-native';
import { useTenant } from '@/tenant/TenantProvider';

const t = messages.ambassador;

/** Barre des trois étapes (ticket, photo, story) ; `progress` : index de l'étape en cours. */
export function AmbassadorProgress({ progress }: { progress: number }) {
  const { palette } = useTenant();
  return (
    <View style={styles.progress} accessibilityRole="progressbar">
      {([t.progress.ticket, t.progress.photo, t.progress.story] as const).map((label, i) => (
        <View key={label} style={styles.progressItem}>
          <View
            style={[
              styles.progressBar,
              { backgroundColor: i <= progress ? palette.primary : palette.border },
            ]}
          />
          <Text
            style={{
              color: i === progress ? palette.accent : palette.textMuted,
              fontWeight: '700',
              fontSize: 12,
            }}
          >
            {label}
          </Text>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  progress: { flexDirection: 'row', gap: 6 },
  progressItem: { flex: 1, gap: 4 },
  progressBar: { height: 4, borderRadius: 2 },
});
