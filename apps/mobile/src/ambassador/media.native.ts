import * as ImagePicker from 'expo-image-picker';
import * as Sharing from 'expo-sharing';
import { Share } from 'react-native';
import { recognitionAvailable } from '../../modules/photo-recognition';
import type { PickedPhoto, Story } from './media';

/**
 * Applications iOS et Android (lot 30, ADR 0039) : photo prise avec l'appareil photo
 * (expo-image-picker), reconnue sur le téléphone par le module local `photo-recognition`, puis
 * partagée telle quelle (expo-sharing). Sans le module natif (Expo Go, application pas à jour),
 * les étapes photo sont masquées comme sur le web.
 */
export const photoSupported = recognitionAvailable;
export type { PickedPhoto, Story };

/** Photo prise avec l'appareil photo ; `denied` si l'accès à la caméra est refusé. */
export async function pickPhoto(): Promise<PickedPhoto | 'denied' | null> {
  const permission = await ImagePicker.requestCameraPermissionsAsync();
  if (!permission.granted) return 'denied';
  const result = await ImagePicker.launchCameraAsync({
    mediaTypes: ['images'],
    quality: 0.8,
    exif: false,
  });
  const asset = result.canceled ? undefined : result.assets[0];
  return asset ? { uri: asset.uri } : null;
}

/** Feuille de partage du système avec la photo ; sans photo, le texte seul. */
export async function shareStory(
  story: Story | null,
  text = '',
): Promise<'shared' | 'downloaded' | 'cancelled'> {
  if (story && (await Sharing.isAvailableAsync())) {
    await Sharing.shareAsync(story.url, { mimeType: 'image/jpeg', UTI: 'public.jpeg' });
    return 'shared';
  }
  const result = await Share.share({ message: text });
  return result.action === Share.sharedAction ? 'shared' : 'cancelled';
}

/** Pas de presse-papiers natif (expo-clipboard non installé) : copie impossible ici. */
export const copyText = (_text: string): Promise<boolean> => Promise.resolve(false);
