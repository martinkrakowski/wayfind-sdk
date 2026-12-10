import { defineConfig } from '@playwright/test';

/** Accessibility tests run against the demo and the scene harness, on software GL. Dev port 5327. */
const PORT = Number(process.env.WAYFIND_A11Y_PORT ?? 5327);

export default defineConfig({
  testDir: '.',
  testMatch: '*.spec.ts',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [['list']],
  timeout: 90_000,
  use: {
    baseURL: `http://localhost:${PORT}`,
    viewport: { width: 1280, height: 800 },
    launchOptions: { args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] },
  },
  webServer: {
    command: `npx vite build && npx vite preview --port ${PORT} --strictPort`,
    cwd: '../../examples/mall',
    port: PORT,
    reuseExistingServer: !process.env.CI,
    timeout: 240_000,
  },
});
