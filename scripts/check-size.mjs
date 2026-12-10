#!/usr/bin/env node
// Bundles each package entry with esbuild (ESM, minified), gzips it and fails when it exceeds the
// budget in scripts/size-budget.json. See docs/architecture.md.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { build } from 'esbuild';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const BUDGET_PATH = join(root, 'scripts', 'size-budget.json');

/** The bundles to measure. The maplibre bundle keeps core and maplibre-gl external. */
export const ENTRIES = {
  core: { entry: join(root, 'packages/core/src/index.ts'), externals: [] },
  maplibre: {
    entry: join(root, 'packages/maplibre/src/index.ts'),
    externals: ['maplibre-gl', '@wayfind-sdk/core'],
  },
  // The opt-in multi-floor entry. Measured on its own, shared code included, so it is a ceiling, not an addition.
  'maplibre/floors': {
    entry: join(root, 'packages/maplibre/src/floors/index.ts'),
    externals: ['maplibre-gl', '@wayfind-sdk/core'],
  },
  // The optional street-map underlay: a style builder, no runtime imports. Nothing in the main entry imports it.
  'maplibre/basemap': {
    entry: join(root, 'packages/maplibre/src/basemap/index.ts'),
    externals: ['maplibre-gl', '@wayfind-sdk/core'],
  },
  // Selection, focus ring, live region and keys. Its own entry so the maplibre entry stays small. Measured alone, it also
  // counts the few shared helpers it imports, which a real app loads once.
  'maplibre/interaction': {
    entry: join(root, 'packages/maplibre/src/interaction/index.ts'),
    externals: ['maplibre-gl', '@wayfind-sdk/core'],
  },
  // Quality tiers, the frame-time governor and context-loss recovery. Its own entry so the maplibre entry stays small.
  'maplibre/quality': {
    entry: join(root, 'packages/maplibre/src/quality/index.ts'),
    externals: ['maplibre-gl', '@wayfind-sdk/core'],
  },
  // The optional three.js layer. three itself is a peer dependency and is never counted. Nothing else imports this entry.
  'maplibre/three': {
    entry: join(root, 'packages/maplibre/src/three/index.ts'),
    externals: ['maplibre-gl', '@wayfind-sdk/core', 'three'],
  },
};

/** Every source file bundled into `entry`, and every module it leaves external. */
export async function inputsOf(entry, externals = []) {
  const result = await build({
    entryPoints: [entry],
    bundle: true,
    write: false,
    metafile: true,
    format: 'esm',
    platform: 'neutral',
    target: 'es2022',
    external: externals,
    logLevel: 'silent',
  });
  const [output] = Object.values(result.metafile.outputs);
  return {
    files: Object.keys(result.metafile.inputs),
    external: (output?.imports ?? []).filter((i) => i.external).map((i) => i.path),
  };
}

/**
 * The optional three.js layer must add nothing to any other entry. Returns a message for each entry that bundles a file
 * from `src/three/` or imports `three`; an empty list means every other entry is byte-for-byte free of it.
 */
export async function threeLeaks(entries = ENTRIES) {
  const leaks = [];
  for (const [name, { entry, externals }] of Object.entries(entries)) {
    if (name === 'maplibre/three') continue;
    const { files, external } = await inputsOf(entry, [...externals, 'three']);
    if (files.some((f) => f.includes('/src/three/'))) leaks.push(`${name} bundles src/three`);
    if (external.some((p) => p === 'three' || p.startsWith('three/'))) leaks.push(`${name} imports three`);
  }
  return leaks;
}

/** Gzipped size in bytes of the minified ESM bundle of `entry`. */
export async function measure(entry, externals = []) {
  const result = await build({
    entryPoints: [entry],
    bundle: true,
    write: false,
    format: 'esm',
    minify: true,
    platform: 'neutral',
    target: 'es2022',
    external: externals,
    logLevel: 'silent',
  });
  const output = result.outputFiles[0];
  if (output === undefined) throw new Error(`esbuild produced no output for ${entry}`);
  return gzipSync(output.contents, { level: 9 }).length;
}

const kb = (bytes) => `${(bytes / 1024).toFixed(2)} kB`;

/** Compares measured sizes with a budget. Returns the table lines and the names over budget. */
export function evaluate(sizes, budget) {
  const lines = [];
  const failed = [];
  for (const [name, bytes] of Object.entries(sizes)) {
    const limit = budget[name]?.maxGzipBytes;
    const over = limit !== undefined && bytes > limit;
    if (over) failed.push(name);
    lines.push(`${name.padEnd(22)} ${kb(bytes).padStart(10)} ${limit === undefined ? 'no budget'.padStart(10) : kb(limit).padStart(10)}  ${over ? 'OVER' : 'ok'}`);
  }
  return { lines, failed };
}

/** Measures every entry against the budget file. Resolves to a process exit code. */
export async function run(budgetPath = BUDGET_PATH, print = console.log) {
  const budget = JSON.parse(readFileSync(budgetPath, 'utf8'));
  const sizes = {};
  for (const [name, { entry, externals }] of Object.entries(ENTRIES)) {
    sizes[name] = await measure(entry, externals);
  }
  const { lines, failed } = evaluate(sizes, budget);
  print(`${'package'.padEnd(22)} ${'gzip'.padStart(10)} ${'budget'.padStart(10)}`);
  for (const line of lines) print(line);
  if (failed.length > 0) print(`Size budget exceeded: ${failed.join(', ')}`);
  const leaks = await threeLeaks();
  for (const leak of leaks) print(`three.js leaked into a default entry: ${leak}`);
  return failed.length > 0 || leaks.length > 0 ? 1 : 0;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  process.exitCode = await run();
}
