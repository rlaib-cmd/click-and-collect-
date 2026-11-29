/**
 * Registre des images locales de Metro, importé par l'entrée web de react-native-svg et absent
 * hors du bundler : les tests de composants n'ont pas d'images locales.
 */
export function getAssetByID(): null {
  return null;
}
