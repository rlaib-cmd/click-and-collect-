import { requireOptionalNativeModule } from 'expo';
import type { PhotoRecognitionNative } from './PhotoRecognition.types';

/**
 * Module natif, ou null s'il n'est pas dans l'application (Expo Go, version installée sans ce
 * module) : jamais d'erreur au chargement.
 */
export default requireOptionalNativeModule<PhotoRecognitionNative>('PhotoRecognition');
