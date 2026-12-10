#!/usr/bin/env node
// B3: three.js is never in a default entry. Bundles every default entry the size check measures (the opt-in entries are
// allowed to differ) and fails when any module of the three package ends up in the bundle's inputs.
import { build } from 'esbuild';
import { fileURLToPath } from 'node:url';
import { ENTRIES } from './check-size.mjs';

const DEFAULT_ENTRIES = ['core', 'maplibre'];
const THREE_SPECIFIER = /^three(\/|$)/;

/** The three.js imports left in `entry`'s bundle. Three is marked external, so a use shows as an import of `three`. */
export async function threeImports(entry, externals = []) {
  const result = await build({
    entryPoints: [entry],
    bundle: true,
    write: false,
    metafile: true,
    format: 'esm',
    platform: 'neutral',
    target: 'es2022',
    external: [...externals, 'three', 'three/*'],
    logLevel: 'silent',
  });
  const imports = Object.values(result.metafile.outputs).flatMap((output) => output.imports.map((i) => i.path));
  return imports.filter((path) => THREE_SPECIFIER.test(path));
}

export async function run(print = console.log) {
  const results = await Promise.all(
    DEFAULT_ENTRIES.map(async (name) => {
      const { entry, externals } = ENTRIES[name];
      return { name, found: [...new Set(await threeImports(entry, externals))] };
    }),
  );
  for (const { name, found } of results) {
    const verdict = found.length === 0 ? 'no three' : 'IMPORTS ' + found.join(', ');
    print(`${name.padEnd(10)} ${verdict}`);
  }
  return results.some(({ found }) => found.length > 0) ? 1 : 0;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  process.exitCode = await run();
}
