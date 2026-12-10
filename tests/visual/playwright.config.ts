import { defineConfig } from '@playwright/test';

/** Goldens are generated and compared only inside the pinned container (see Dockerfile). */
export const IN_CONTAINER = process.env.WAYFIND_VISUAL_DOCKER === '1';
const PORT = Number(process.env.WAYFIND_VISUAL_PORT ?? 5321);

export default defineConfig({
  testDir: '.',
  testMatch: '*.spec.ts',
  snapshotPathTemplate: '{testDir}/__screenshots__/{testFileName}/{arg}{ext}',
  // A local run can never rewrite a golden: the screenshot tests also skip themselves outside the container.
  updateSnapshots: IN_CONTAINER ? 'missing' : 'none',
  expect: { toHaveScreenshot: { maxDiffPixelRatio: 0.002, threshold: 0.2, animations: 'disabled' } },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [['list']],
  timeout: 90_000,
  use: {
    baseURL: `http://localhost:${PORT}`,
    viewport: { width: 1280, height: 800 },
    deviceScaleFactor: 1,
    // Software GL on every machine, so rasterisation does not depend on a GPU.
    launchOptions: { args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] },
  },
  projects: [
    { name: 'desktop', grepInvert: /@phone/ },
    { name: 'phone', grep: /@phone/, use: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 } },
  ],
  webServer: {
    command: `npx vite build && npx vite preview --port ${PORT} --strictPort`,
    cwd: '../../examples/mall',
    port: PORT,
    reuseExistingServer: !process.env.CI,
    timeout: 240_000,
  },
});
