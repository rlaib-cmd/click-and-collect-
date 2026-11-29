import { StyleSheet } from 'react-native';

/** Styles communs aux blocs du récapitulatif (lot 29 : découpage de l'écran). */
export const checkoutStyles = StyleSheet.create({
  title: { fontSize: 32, lineHeight: 40 },
  section: { gap: 8 },
  h2: { fontSize: 18, fontWeight: '700', marginTop: 8 },
  input: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, minHeight: 48, fontSize: 16 },
});
