/**
 * Version web (lot 30, ADR 0039) : les étapes photo (ticket et produit) sont réservées aux
 * applications, où la reconnaissance se fait sur le téléphone. Ici, le client est invité à
 * télécharger l'application ; il peut encore scanner le QR de son ticket ou taper son numéro et
 * son montant, puis partager sa story depuis Instagram.
 */
export const photoSupported = false;

/** Photo prise par le client (fichier local). */
export interface PickedPhoto {
  readonly uri: string;
}

/** Image de la story à partager. */
export interface Story {
  readonly url: string;
}

export const pickPhoto = (): Promise<PickedPhoto | 'denied' | null> => Promise.resolve(null);

/** Pas d'image à partager sur le web : rien à ouvrir. */
export const shareStory = (
  _story: Story | null,
  _text = '',
): Promise<'shared' | 'downloaded' | 'cancelled'> => Promise.resolve('cancelled');

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}
