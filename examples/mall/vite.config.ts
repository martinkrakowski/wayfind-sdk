import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

const src = (path: string): string => fileURLToPath(new URL(path, import.meta.url));

export default defineConfig({
  plugins: [react()],
  resolve: {
    // Longer (subpath) aliases must come first. Sources are used directly, so no prior build is needed.
    alias: [
      { find: '@wayfind-sdk/core/render-geometry', replacement: src('../../packages/core/src/render-geometry/index.ts') },
      { find: '@wayfind-sdk/core', replacement: src('../../packages/core/src/index.ts') },
      { find: '@wayfind-sdk/fixtures', replacement: src('../../packages/fixtures/src/index.ts') },
      { find: '@wayfind-sdk/maplibre/floors', replacement: src('../../packages/maplibre/src/floors/index.ts') },
      { find: '@wayfind-sdk/maplibre/basemap', replacement: src('../../packages/maplibre/src/basemap/index.ts') },
      { find: '@wayfind-sdk/maplibre/quality', replacement: src('../../packages/maplibre/src/quality/index.ts') },
      { find: '@wayfind-sdk/maplibre/three', replacement: src('../../packages/maplibre/src/three/index.ts') },
      { find: '@wayfind-sdk/maplibre/interaction', replacement: src('../../packages/maplibre/src/interaction/index.ts') },
      { find: '@wayfind-sdk/maplibre', replacement: src('../../packages/maplibre/src/index.ts') },
      { find: '@wayfind-sdk/react', replacement: src('../../packages/react/src/index.ts') },
    ],
  },
  server: { port: 5310, strictPort: true },
});
