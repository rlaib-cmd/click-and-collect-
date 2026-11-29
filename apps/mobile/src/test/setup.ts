import { cleanup } from '@testing-library/react';
import { afterEach, vi } from 'vitest';

// Rendu des composants (lot 29) : React attend cet indicateur pour les mises à jour sous `act`.
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

afterEach(() => cleanup());

// Modules natifs ou liés au routeur, simulés une fois pour tous les tests de composants.
vi.mock('expo-router', () => ({
  router: {
    navigate: vi.fn(),
    push: vi.fn(),
    replace: vi.fn(),
    back: vi.fn(),
    setParams: vi.fn(),
  },
  useLocalSearchParams: () => ({}),
  useSegments: () => [],
}));

vi.mock('expo-image', async () => {
  const { createElement } = await import('react');
  return {
    Image: (props: { accessibilityLabel?: string }) =>
      createElement('img', { alt: props.accessibilityLabel ?? '' }),
  };
});

vi.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
}));

vi.mock('@react-native-async-storage/async-storage', () => ({
  default: {
    getItem: vi.fn(() => Promise.resolve(null)),
    setItem: vi.fn(() => Promise.resolve()),
    removeItem: vi.fn(() => Promise.resolve()),
  },
}));
