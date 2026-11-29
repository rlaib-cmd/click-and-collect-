import { StyleSheet } from 'react-native';
import { radius } from '@/components/ui';

/** Styles communs aux blocs de la fiche produit (lot 29 : découpage de l'écran). */
export const productStyles = StyleSheet.create({
  group: { marginTop: 16, gap: 6 },
  groupCard: {
    padding: 16,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
  },
  groupTitle: { fontSize: 17, lineHeight: 22, flexShrink: 1 },
  qty: { minWidth: 24, textAlign: 'center', fontSize: 18, fontWeight: '700' },
});
