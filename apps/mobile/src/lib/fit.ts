/**
 * Taille du QR code de « Ma carte » pour que tout l'écran tienne sans défilement : la hauteur
 * disponible (zone au-dessus de la barre d'onglets) moins la hauteur des autres éléments, bornée
 * entre un minimum lisible en caisse et un maximum confortable. Sans mesure (0), le maximum.
 */
export const QR_MIN = 150;
export const QR_MAX = 220;

export function fitQrSize(available: number, others: number): number {
  if (available <= 0) return QR_MAX;
  return Math.max(QR_MIN, Math.min(QR_MAX, Math.floor(available - others)));
}
