#!/usr/bin/env node
// Geometry budget (quality bar B4 and B6): triangles and gzipped render GeoJSON per level, simplified against not,
// and the number of style layers one scene adds. Usage: npm run perf:geometry [-- --json]
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { build } from 'esbuild';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const BUDGET = { trianglesVisible: 80_000, gzipBytesPerLevel: 250 * 1024, layers: 60 };

const dir = mkdtempSync(join(tmpdir(), 'wayfind-perf-'));
try {
  const entry = join(dir, 'entry.ts');
  writeFileSync(
    entry,
    `export * from ${JSON.stringify(join(root, 'packages/core/src/index.ts'))};
     export * from ${JSON.stringify(join(root, 'packages/core/src/render-geometry/index.ts'))};
     export * from ${JSON.stringify(join(root, 'packages/fixtures/src/index.ts'))};
     export * from ${JSON.stringify(join(root, 'packages/maplibre/src/index.ts'))};`,
  );
  const out = join(dir, 'bundle.mjs');
  await build({ entryPoints: [entry], bundle: true, outfile: out, format: 'esm', platform: 'node', external: ['maplibre-gl'], logLevel: 'silent', loader: { '.json': 'json' } });
  const sdk = await import(out);
  const venue = sdk.parseVenue(sdk.greenfieldCommons);
  const section = sdk.buildRenderGeometry(venue);

  const ringsOf = (g) => (g.type === 'Polygon' ? g.coordinates : g.coordinates.flat());
  const vertices = (g) => ringsOf(g).reduce((n, ring) => n + ring.length - 1, 0);
  /** A flat polygon fills in n-2 triangles per ring; an extruded block adds two triangles for each wall. */
  const triangles = (g, extruded) => ringsOf(g).reduce((n, ring) => n + Math.max(0, ring.length - 3) + (extruded ? 2 * (ring.length - 1) : 0), 0);

  const rows = [];
  for (const level of venue.levels) {
    const derived = sdk.deriveLevelGeometry(venue, level.id, sdk.lightTheme);
    const built = section.levels.find((l) => l.levelId === level.id);
    const count = (units, roofs) => {
      const all = [...units.map((u) => [u.geometry, u.extruded]), ...roofs.map((r) => [r, true])];
      return { vertices: all.reduce((n, [g]) => n + vertices(g), 0), triangles: all.reduce((n, [g, e]) => n + triangles(g, e), 0) };
    };
    const runtime = count(derived.units.map((u) => ({ geometry: u.geometry, extruded: u.properties.extruded })), derived.roofs.map((r) => r.geometry));
    const precomputed = count(built.units.map((u) => ({ geometry: u.geometry, extruded: u.roof !== undefined })), built.units.flatMap((u) => (u.roof ? [u.roof] : [])));
    const json = JSON.stringify({ units: derived.units, roofs: derived.roofs, floor: derived.floor });
    const builtJson = JSON.stringify({ units: built.units, floor: built.floor });
    rows.push({ level: level.id, runtime, precomputed, gzipBytes: gzipSync(json).length, gzipBytesPrecomputed: gzipSync(builtJson).length });
  }
  const layers = {
    cartography: sdk.buildCartographyLayers(sdk.lightTheme, venue.defaultLevelId).length,
    labels: sdk.buildLabelLayers(sdk.lightTheme, venue.defaultLevelId, [], 1).length,
  };
  layers.route = Object.keys(sdk.ROUTE_3D_LAYER_IDS).length;
  layers.total = layers.cartography + layers.labels + layers.route;
  const worst = Math.max(...rows.map((r) => r.precomputed.triangles));
  const result = { venue: venue.meta.id, budget: BUDGET, levels: rows, layers, worstLevelTriangles: worst };
  console.log(JSON.stringify(result, null, 2));
  const failures = [];
  if (worst > BUDGET.trianglesVisible) failures.push(`${worst} triangles on one level (budget ${BUDGET.trianglesVisible})`);
  if (layers.total > BUDGET.layers) failures.push(`${layers.total} layers (budget ${BUDGET.layers})`);
  for (const row of rows) if (row.gzipBytesPrecomputed > BUDGET.gzipBytesPerLevel) failures.push(`${row.level}: ${row.gzipBytesPrecomputed} gzip bytes (budget ${BUDGET.gzipBytesPerLevel})`);
  if (failures.length > 0) {
    console.error(`perf:geometry failed:\n${failures.join('\n')}`);
    process.exitCode = 1;
  }
} finally {
  rmSync(dir, { recursive: true, force: true });
}
