// Shared by the perf scripts: serve the example build, launch Chromium in a chosen GL mode, summarise numbers.
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
export const PORT = Number(process.env.WAYFIND_PERF_PORT ?? 5328);

/** Chromium launch arguments per GL mode. `software` is what CI and the pinned container use; `native` uses the machine's GPU. */
const GL_ARGS = {
  software: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
  native: ['--ignore-gpu-blocklist', '--enable-gpu-rasterization'],
};

export function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (!arg.startsWith('--')) continue;
    const next = argv[i + 1];
    if (next === undefined || next.startsWith('--')) out[arg.slice(2)] = true;
    else {
      out[arg.slice(2)] = next;
      i++;
    }
  }
  return out;
}

/** Build the example into a temporary folder and serve it with `vite preview` on the perf port. Returns a function that stops the server. */
export async function serveExample() {
  const cwd = join(root, 'examples', 'mall');
  const outDir = mkdtempSync(join(tmpdir(), 'wayfind-perf-dist-'));
  await new Promise((resolve, reject) => {
    const build = spawn('npx', ['vite', 'build', '--outDir', outDir, '--emptyOutDir'], { cwd, stdio: 'ignore' }); // NOSONAR: dev-only script, npx from the developer's PATH
    build.on('exit', (code) => (code === 0 ? resolve() : reject(new Error(`vite build failed (${code})`))));
  });
  const server = spawn('npx', ['vite', 'preview', '--outDir', outDir, '--port', String(PORT), '--strictPort'], { cwd, stdio: 'ignore' }); // NOSONAR
  const stop = () => {
    server.kill();
    rmSync(outDir, { recursive: true, force: true });
  };
  for (let i = 0; i < 100; i++) {
    try {
      if ((await fetch(`http://localhost:${PORT}/`)).ok) return stop;
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 200));
    }
  }
  stop();
  throw new Error('preview server did not start');
}

export async function launch(gl, cpuThrottle = 1) {
  // `native` uses the full Chromium in its new headless mode, which can reach the GPU; the default headless shell cannot.
  const browser = await chromium.launch({ channel: gl === 'native' ? 'chromium' : undefined, args: GL_ARGS[gl] ?? GL_ARGS.software });
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 });
  const page = await context.newPage();
  if (cpuThrottle > 1) await (await context.newCDPSession(page)).send('Emulation.setCPUThrottlingRate', { rate: cpuThrottle });
  return { browser, page };
}

export async function openHarness(page, query) {
  await page.goto(`http://localhost:${PORT}/?harness=1&${query}`);
  await page.waitForFunction(() => document.documentElement.dataset.wayfindReady === 'true', undefined, { timeout: 60_000 });
}

export async function glRenderer(page) {
  return page.evaluate(() => {
    const gl = document.createElement('canvas').getContext('webgl');
    const info = gl?.getExtension('WEBGL_debug_renderer_info');
    return info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : 'unknown';
  });
}

const quantile = (sorted, q) => sorted[Math.min(sorted.length - 1, Math.ceil(q * sorted.length) - 1)] ?? 0;

/** Median fps, p95 and p99 frame time, longest frame, from frame intervals in ms. */
export function summarise(frames) {
  const sorted = frames.toSorted((a, b) => a - b);
  const median = quantile(sorted, 0.5);
  const round = (n) => Math.round(n * 10) / 10;
  return { frames: frames.length, medianFps: round(1000 / median), medianMs: round(median), p95Ms: round(quantile(sorted, 0.95)), p99Ms: round(quantile(sorted, 0.99)), maxMs: round(sorted.at(-1) ?? 0) };
}
