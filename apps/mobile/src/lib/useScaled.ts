import { useWindowDimensions } from 'react-native';
import { scaledSize } from './responsive';

/** Tailles de maquette ramenées à l'écran ; suit la fenêtre (rotation, web redimensionné). */
export function useScaled(): (base: number) => number {
  const { width } = useWindowDimensions();
  return (base: number) => scaledSize(base, width);
}
