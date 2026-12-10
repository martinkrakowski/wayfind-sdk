#!/usr/bin/env node
// Builds the four consumer packages, packs them into artifacts/ and writes artifacts/manifest.json.
// Usage: node scripts/pack.mjs [--allow-dirty]. Never publishes anything.
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
export const ARTIFACTS_DIR = join(root, 'artifacts');

/** The packages a consumer installs from tarballs. */
export const PACKAGES = ['@wayfind-sdk/core', '@wayfind-sdk/fixtures', '@wayfind-sdk/maplibre', '@wayfind-sdk/react'];

/** Paths (relative to the package root) every tarball of `name` must contain. */
export function requiredFiles(name) {
  const base = ['dist/index.js', 'dist/index.d.ts', 'LICENSE'];
  return name === '@wayfind-sdk/fixtures' ? [...base, 'dist/greenfield-commons/venue.json'] : base;
}

/** The required paths missing from `files` (a list of tarball-relative paths). */
export function missingFiles(name, files) {
  const present = new Set(files);
  return requiredFiles(name).filter((path) => !present.has(path));
}

export function sha256Of(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

/** Builds the manifest object; `packages` is a list of `{ name, file, sha256 }`. */
export function buildManifest({ commit, dirty, packages }) {
  return {
    commit,
    dirty,
    packages: packages.map(({ name, file, sha256 }) => ({ name, file, sha256 })),
  };
}

/** Throws unless the tree is clean or `allowDirty` is set. */
export function assertClean({ dirty, allowDirty }) {
  if (dirty && !allowDirty) {
    throw new Error('the working tree is dirty; commit or stash, or pass --allow-dirty');
  }
}

function run(command, args) {
  const result = spawnSync(command, args, { cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (result.status !== 0) {
    throw new Error(`${command} ${args.join(' ')} failed:\n${result.stdout}${result.stderr}`);
  }
  return result.stdout;
}

function treeIsDirty() {
  return run('git', ['status', '--porcelain']).trim() !== '';
}

function packOne(name) {
  const output = run('npm', ['pack', '-w', name, '--pack-destination', 'artifacts', '--json', '--ignore-scripts']);
  const [entry] = JSON.parse(output);
  const files = entry.files.map((file) => file.path);
  const missing = missingFiles(name, files);
  if (missing.length > 0) {
    throw new Error(`${name} tarball is missing: ${missing.join(', ')}`);
  }
  return { name, file: entry.filename, sha256: sha256Of(readFileSync(join(ARTIFACTS_DIR, entry.filename))) };
}

/** Packs the four packages into artifacts/ and returns the manifest it wrote. */
export function packPackages({ build = true, allowDirty = false } = {}) {
  const dirty = treeIsDirty();
  assertClean({ dirty, allowDirty });
  if (build) run('npm', ['run', 'build']);
  rmSync(ARTIFACTS_DIR, { recursive: true, force: true });
  mkdirSync(ARTIFACTS_DIR, { recursive: true });
  const packages = PACKAGES.map(packOne);
  const commit = run('git', ['rev-parse', 'HEAD']).trim();
  const manifest = buildManifest({ commit, dirty, packages });
  writeFileSync(join(ARTIFACTS_DIR, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);
  return manifest;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    const manifest = packPackages({ allowDirty: process.argv.includes('--allow-dirty') });
    console.log(`packed ${manifest.packages.length} packages at ${manifest.commit.slice(0, 12)}${manifest.dirty ? ' (dirty)' : ''}`);
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
}
