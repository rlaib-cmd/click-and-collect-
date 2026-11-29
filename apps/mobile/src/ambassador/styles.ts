import { StyleSheet } from 'react-native';

/** Styles communs aux étapes du parcours ambassadeur (lot 29 : découpage de l'écran). */
export const ambassadorStyles = StyleSheet.create({
  h1: { fontSize: 28, fontWeight: '900' },
  handle: { fontSize: 26, fontWeight: '900' },
  input: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 14, minHeight: 48, fontSize: 16 },
  scanned: { borderWidth: 2, borderRadius: 12, padding: 14, gap: 4 },
  link: { minHeight: 44, justifyContent: 'center' },
  preview: { width: '100%', aspectRatio: 9 / 16, backgroundColor: '#00000010' },
});
