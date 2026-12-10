import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const src = (path: string): string => fileURLToPath(new URL(path, import.meta.url));

export default defineConfig({
  resolve: {
    // Longer (subpath) aliases must come first.
    alias: [
      { find: '@wayfind-sdk/core/render-geometry', replacement: src('./packages/core/src/render-geometry/index.ts') },
      { find: '@wayfind-sdk/core/testing', replacement: src('./packages/core/src/testing/index.ts') },
      { find: '@wayfind-sdk/core', replacement: src('./packages/core/src/index.ts') },
      { find: '@wayfind-sdk/fixtures', replacement: src('./packages/fixtures/src/index.ts') },
      { find: '@wayfind-sdk/maplibre/floors', replacement: src('./packages/maplibre/src/floors/index.ts') },
      { find: '@wayfind-sdk/maplibre/basemap', replacement: src('./packages/maplibre/src/basemap/index.ts') },
      { find: '@wayfind-sdk/maplibre/quality', replacement: src('./packages/maplibre/src/quality/index.ts') },
      { find: '@wayfind-sdk/maplibre/three', replacement: src('./packages/maplibre/src/three/index.ts') },
      { find: '@wayfind-sdk/maplibre/interaction', replacement: src('./packages/maplibre/src/interaction/index.ts') },
      { find: '@wayfind-sdk/maplibre/testing', replacement: src('./packages/maplibre/src/testing/index.ts') },
      { find: '@wayfind-sdk/maplibre', replacement: src('./packages/maplibre/src/index.ts') },
      { find: '@wayfind-sdk/react', replacement: src('./packages/react/src/index.ts') },
      { find: '@wayfind-sdk/cli', replacement: src('./packages/cli/src/index.ts') },
      { find: '@wayfind-sdk/adapter-indrz', replacement: src('./packages/adapter-indrz/src/index.ts') },
    ],
  },
  test: {
    environment: 'node',
    include: ['examples/*/src/**/*.test.{ts,tsx}', 'packages/*/test/**/*.test.{ts,tsx}', 'scripts/test/**/*.test.ts'],
  },
});
