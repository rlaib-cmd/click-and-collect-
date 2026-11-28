import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View, type ViewStyle } from 'react-native';
import { Icon, type IconName } from '@/components/icons';
import { useTenant } from '@/tenant/TenantProvider';
import {
  cardBackground,
  displayText,
  pageBackground,
  radius,
  softShadow,
  space,
  strongText,
} from './tokens';

/** Carte blanche à ombre douce, posée sur le fond gris des écrans. */
export function Card({
  children,
  style,
}: {
  children: ReactNode;
  style?: ViewStyle | ViewStyle[];
}) {
  const { palette } = useTenant();
  return (
    <View
      style={[
        styles.card,
        { backgroundColor: cardBackground(palette), borderColor: palette.border },
        softShadow(palette),
        style,
      ]}
    >
      {children}
    </View>
  );
}

/** Grand titre centré d'un écran à onglet (« Ma carte », « Ma commande », « Mon compte »). */
export function ScreenTitle({
  children,
  compact = false,
}: {
  children: string;
  /** Écrans qui doivent tenir sans défilement (Ma carte, Ma commande). */
  compact?: boolean;
}) {
  const { palette, style } = useTenant();
  return (
    <Text
      style={[
        styles.screenTitle,
        displayText(style),
        compact ? styles.screenTitleCompact : null,
        { color: palette.text },
      ]}
      accessibilityRole="header"
    >
      {children}
    </Text>
  );
}

/** Titre de section avec lien facultatif à droite. */
export function SectionHeader({
  title,
  action,
  onAction,
}: {
  title: string;
  action?: string;
  onAction?: () => void;
}) {
  const { palette, style } = useTenant();
  return (
    <View style={styles.sectionHead}>
      <Text
        style={[styles.sectionTitle, strongText(style), { color: palette.text }]}
        accessibilityRole="header"
      >
        {title}
      </Text>
      {action && onAction ? (
        <Pressable accessibilityRole="link" onPress={onAction} style={styles.sectionLink}>
          <Text style={[styles.sectionAction, { color: palette.text }]}>{action}</Text>
          <Icon name="chevron" color={palette.text} size={16} />
        </Pressable>
      ) : null}
    </View>
  );
}

/**
 * Ticket à détacher : partie haute, ligne pointillée avec deux encoches, talon en bas.
 * `stubColor` colore le talon (couleur de l'enseigne pour « Comptoir retrait ») ; `compact` resserre
 * les marges pour qu'un écran tienne sans défilement.
 */
export function Ticket({
  children,
  stub,
  stubColor,
  compact = false,
}: {
  children: ReactNode;
  stub?: ReactNode;
  stubColor?: string;
  compact?: boolean;
}) {
  const { palette } = useTenant();
  const paper = cardBackground(palette);
  const hole = pageBackground(palette);
  return (
    <View style={[styles.ticket, softShadow(palette, 2)]}>
      <View
        style={[
          styles.ticketTop,
          compact ? styles.ticketTopCompact : null,
          { backgroundColor: paper },
        ]}
      >
        {children}
      </View>
      <View
        style={[styles.perforation, { backgroundColor: stubColor ?? paper }]}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      >
        <View style={[styles.perforationTop, { backgroundColor: paper }]} />
        <View style={[styles.dots, { borderColor: stubColor ? palette.text : palette.border }]} />
        <View style={[styles.notch, styles.notchLeft, { backgroundColor: hole }]} />
        <View style={[styles.notch, styles.notchRight, { backgroundColor: hole }]} />
      </View>
      <View
        style={[
          styles.ticketStub,
          compact ? styles.ticketStubCompact : null,
          { backgroundColor: stubColor ?? paper },
        ]}
      >
        {stub ?? <View style={styles.emptyStub} />}
      </View>
    </View>
  );
}

/** Ligne de liste : icône, titre, sous-titre facultatif, chevron ; zone tactile ≥ 44 points. */
export function ListRow({
  icon,
  title,
  subtitle,
  onPress,
  last = false,
  accessibilityLabel,
}: {
  icon: IconName;
  title: string;
  subtitle?: string | null;
  onPress: () => void;
  last?: boolean;
  accessibilityLabel?: string;
}) {
  const { palette, style } = useTenant();
  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={accessibilityLabel ?? (subtitle ? `${title}, ${subtitle}` : title)}
      onPress={onPress}
      style={({ pressed }) => [
        styles.row,
        last ? null : { borderBottomWidth: StyleSheet.hairlineWidth, borderColor: palette.border },
        { opacity: pressed ? 0.6 : 1 },
      ]}
    >
      <Icon name={icon} color={palette.text} size={26} />
      <View style={styles.rowText}>
        <Text style={[styles.rowTitle, strongText(style), { color: palette.text }]}>{title}</Text>
        {subtitle ? (
          <Text style={[styles.rowSubtitle, { color: palette.textMuted }]} numberOfLines={1}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      <Icon name="chevron" color={palette.text} size={20} />
    </Pressable>
  );
}

const NOTCH = 22;

const styles = StyleSheet.create({
  card: {
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
  },
  screenTitle: { fontSize: 34, lineHeight: 42, textAlign: 'center' },
  screenTitleCompact: { fontSize: 26, lineHeight: 32 },
  sectionHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space.md,
  },
  sectionTitle: { fontSize: 20, lineHeight: 26, flexShrink: 1 },
  sectionLink: { flexDirection: 'row', alignItems: 'center', gap: 2, minHeight: 44 },
  sectionAction: { fontWeight: '700', fontSize: 14 },
  ticket: { borderRadius: radius.lg },
  ticketTop: {
    borderTopLeftRadius: radius.lg,
    borderTopRightRadius: radius.lg,
    alignItems: 'center',
    paddingHorizontal: space.xl,
    paddingTop: space.xl,
    paddingBottom: space.sm,
    gap: space.md,
  },
  ticketTopCompact: { paddingTop: space.md, paddingBottom: space.xs, gap: space.sm },
  ticketStubCompact: { paddingTop: space.xs, paddingBottom: space.md },
  perforation: { height: NOTCH, justifyContent: 'center', overflow: 'hidden' },
  perforationTop: { position: 'absolute', top: 0, left: 0, right: 0, height: NOTCH / 2 },
  dots: {
    marginHorizontal: NOTCH,
    borderTopWidth: 2,
    borderStyle: 'dotted',
  },
  notch: {
    position: 'absolute',
    top: 0,
    width: NOTCH,
    height: NOTCH,
    borderRadius: NOTCH / 2,
  },
  notchLeft: { left: -NOTCH / 2 },
  notchRight: { right: -NOTCH / 2 },
  ticketStub: {
    borderBottomLeftRadius: radius.lg,
    borderBottomRightRadius: radius.lg,
    alignItems: 'center',
    paddingHorizontal: space.xl,
    paddingTop: space.sm,
    paddingBottom: space.xl,
    gap: space.xs,
  },
  emptyStub: { height: space.sm },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.lg,
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
    minHeight: 64,
  },
  rowText: { flex: 1, gap: 2 },
  rowTitle: { fontSize: 17, lineHeight: 22 },
  rowSubtitle: { fontSize: 14 },
});
