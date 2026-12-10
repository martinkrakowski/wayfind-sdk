#!/usr/bin/env node
// Packs the four packages, installs the tarballs into a throwaway project (no workspace links, no
// aliases) and runs this same file there with --consumer, so every import resolves by package name
// against the packed dist. Usage: node scripts/smoke-dist.mjs
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

function fail(message) {
  throw new Error(`smoke-dist: ${message}`);
}

/** Runs inside the consumer project: plain Node ESM, imports by package name. */
async function consume() {
  const core = await import('@wayfind-sdk/core');
  const fixtures = await import('@wayfind-sdk/fixtures');
  const venue = core.parseVenue(fixtures.greenfieldCommons);
  const router = core.createLocalRouter(venue);
  const ids = fixtures.GREENFIELD_COMMONS_IDS;
  for (const accessible of [false, true]) {
    const result = router.routeSync({ origin: ids.northEntrance, destination: ids.anchorEast, accessible });
    if (!result.ok) fail(`route (accessible=${accessible}) failed: ${result.reason}`);
    const maneuvers = result.route.legs.flatMap((leg) => core.buildManeuvers(leg, venue));
    if (maneuvers.length === 0) fail(`route (accessible=${accessible}) produced no manoeuvres`);
  }
  await import('@wayfind-sdk/core/testing');
  await import('@wayfind-sdk/core/render-geometry');
  const maplibre = await import('@wayfind-sdk/maplibre');
  await import('@wayfind-sdk/maplibre/testing');
  const floors = await import('@wayfind-sdk/maplibre/floors');
  if (typeof floors.createFloorController !== 'function') fail('the floors entry exports no createFloorController');
  const basemap = await import('@wayfind-sdk/maplibre/basemap');
  if (!basemap.basemapMapOptions().attributionControl.customAttribution.includes('OpenStreetMap')) fail('the basemap entry lacks attribution');
  const interaction = await import('@wayfind-sdk/maplibre/interaction');
  if (typeof interaction.createInteraction !== 'function') fail('maplibre/interaction does not export createInteraction');
  const quality = await import('@wayfind-sdk/maplibre/quality');
  if (typeof quality.createQuality !== 'function') fail('maplibre/quality does not export createQuality');
  const react = await import('@wayfind-sdk/react');
  if (Object.keys(maplibre).length === 0 || Object.keys(react).length === 0) fail('an entry point exports nothing');
  console.log('smoke-dist: ok');
}

/** Packs, installs the tarballs into a temp project and runs the consumer there. */
async function main() {
  const { packPackages, ARTIFACTS_DIR } = await import('./pack.mjs');
  const manifest = packPackages({ build: false, allowDirty: true });
  const dir = mkdtempSync(join(tmpdir(), 'wayfind-smoke-'));
  try {
    writeFileSync(join(dir, 'package.json'), JSON.stringify({ name: 'wayfind-smoke', private: true, type: 'module' }));
    const tarballs = manifest.packages.map((pkg) => join(ARTIFACTS_DIR, pkg.file));
    // Dev/CI-only script: npm is resolved from the developer's or CI runner's own PATH by design.
    const npmArgs = ['install', '--ignore-scripts', '--no-audit', '--no-fund', ...tarballs];
    const install = spawnSync('npm', npmArgs, { cwd: dir, encoding: 'utf8' }); // NOSONAR
    if (install.status !== 0) fail(`npm install failed:\n${install.stdout}${install.stderr}`);
    copyFileSync(fileURLToPath(import.meta.url), join(dir, 'consumer.mjs'));
    const run = spawnSync(process.execPath, ['consumer.mjs', '--consumer'], { cwd: dir, encoding: 'utf8' });
    process.stdout.write(run.stdout);
    if (run.status !== 0) fail(`consumer failed:\n${run.stderr}`);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const entry = process.argv.includes('--consumer') ? consume : main;
try {
  await entry();
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
}
