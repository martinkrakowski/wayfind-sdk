#!/usr/bin/env node
// Records INDRZ responses into ./recorded for a reviewer to compare with the adapter's assumptions.
//   INDRZ_BASE_URL=https://your-instance [INDRZ_TOKEN=...] node record-fixtures.mjs [queries.json]
// queries.json: { "buildingId": 1, "floorId": 2, "spaceIds": [1, 2], "poiIds": [3, 4], "searchTerm": "books" }
// The token is sent as a header only and is never written to disk or printed.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const baseUrl = (process.env.INDRZ_BASE_URL ?? '').replace(/\/+$/u, '');
const token = process.env.INDRZ_TOKEN;
if (baseUrl === '') {
  console.error('Set INDRZ_BASE_URL to the server root, for example https://maps.example.org');
  process.exit(1);
}

const queriesPath = process.argv[2];
const queries = queriesPath === undefined ? {} : JSON.parse(await readFile(queriesPath, 'utf8'));
const building = queries.buildingId ?? 1;
const floor = queries.floorId ?? 1;
const [spaceA = 1, spaceB = 2] = queries.spaceIds ?? [];
const [poiA = 1, poiB = 2] = queries.poiIds ?? [];

const requests = {
  'buildings.json': 'buildings/',
  'floors.json': `buildings/${building}/floors/`,
  'spaces-floor.json': `buildings/${building}/floors/${floor}/spaces/`,
  'poi.json': 'poi/',
  'poi-category.json': 'poi/category/',
  'search.json': `search/${encodeURIComponent(queries.searchTerm ?? 'a')}/`,
  'route-space-space.json': `directions/space=${spaceA}&space=${spaceB}&type=0/`,
  'route-space-space-accessible.json': `directions/space=${spaceA}&space=${spaceB}&type=1/`,
  'route-poi-poi.json': `directions/poi=${poiA}&poi=${poiB}&type=0/`,
};

const headers = { Accept: 'application/json' };
if (token) headers.Authorization = `Token ${token}`;

const outDir = join(here, '..', 'recorded');
await mkdir(outDir, { recursive: true });

for (const [file, path] of Object.entries(requests)) {
  const response = await fetch(`${baseUrl}/api/v1/${path}`, { headers });
  const text = await response.text();
  let keys = 'not JSON';
  try {
    const body = JSON.parse(text);
    keys = Array.isArray(body) ? `array of ${body.length}` : Object.keys(body).join(', ');
  } catch {
    // Keep the raw text; the keys column says it was not JSON.
  }
  await writeFile(join(outDir, file), text);
  console.log(`${response.status} ${path} -> ${file}: ${keys}`);
}
