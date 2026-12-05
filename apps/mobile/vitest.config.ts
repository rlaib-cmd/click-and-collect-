import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const src = fileURLToPath(new URL('./src/', import.meta.url));
const require = createRequire(import.meta.url);
/** Entrée web de react-native-svg (celle que choisit le bundler d'Expo pour le web). */
const svgWeb = join(
  dirname(require.resolve('react-native-svg/package.json')),
  'lib/module/ReactNativeSVG.web.js',
);

/**
 * Deux projets (lot 29, ADR 0037) :
 * - `unit` : modules TypeScript purs (`*.test.ts`), dans Node, comme avant ;
 * - `components` : rendu des composants (`*.test.tsx`) dans jsdom, React Native remplacé par
 *   react-native-web (celui de la version web d'Expo). Les modules natifs sont simulés dans
 *   `src/test/setup.ts`.
 */
export default defineConfig({
  test: {
    projects: [
      { test: { name: 'unit', include: ['src/**/*.test.ts', 'modules/**/*.test.ts'] } },
      {
        define: { __DEV__: 'false' },
        resolve: {
          alias: [
            { find: /^react-native$/, replacement: 'react-native-web' },
            { find: /^react-native-svg$/, replacement: svgWeb },
            {
              find: /^@react-native\/assets-registry\/registry$/,
              replacement: `${src}test/assets-registry.ts`,
            },
            { find: /^@\//, replacement: src },
          ],
          // Variantes web d'abord (`*.web.tsx`), comme le bundler d'Expo pour le web.
          extensions: ['.web.tsx', '.web.ts', '.web.js', '.tsx', '.ts', '.mjs', '.js', '.json'],
        },
        test: {
          name: 'components',
          environment: 'jsdom',
          include: ['src/**/*.test.tsx'],
          setupFiles: ['./src/test/setup.ts'],
          // Paquets React Native publiés en ESM qui importent `react-native` : transformés par
          // Vite pour que l'alias vers react-native-web s'applique aussi chez eux.
          server: { deps: { inline: [/react-native-svg/] } },
        },
      },
    ],
  },
});
