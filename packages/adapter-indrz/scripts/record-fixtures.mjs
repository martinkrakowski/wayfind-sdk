#!/usr/bin/env node
// Records INDRZ responses into ./recorded for a reviewer to compare with the adapter's assumptions.
//   INDRZ_BASE_URL=https://your-instance [INDRZ_TOKEN=...] node record-fixtures.mjs
// Optional queries, read from recorded/queries.json (a fixed path; no CLI arguments are accepted):
//   { "buildingId": 1, "floorId": 2, "spaceIds": [1, 2], "poiIds": [3, 4], "searchTerm": "books" }
// The token is sent as a header only and is never written to disk or printed.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join, relative, resolve, isAbsolute } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const token = process.env.INDRZ_TOKEN;

/** The server root, parsed and checked: http(s) only, no credentials, query or fragment. */
function serverRoot(raw) {
  let url;
  try {
    url = new URL(raw);
  } catch {
    console.error('Set INDRZ_BASE_URL to the server root, for example https://maps.example.org');
    process.exit(1);
  }
  const plain = url.username === '' && url.password === '' && url.search === '' && url.hash === '';
  if (!['http:', 'https:'].includes(url.protocol) || !plain) {
    console.error('INDRZ_BASE_URL must be an http(s) server root with no credentials, query or fragment');
    process.exit(1);
  }
  let path = url.pathname;
  while (path.endsWith('/')) path = path.slice(0, -1);
  return new URL(`${path}/api/v1/`, url.origin);
}
const apiRoot = serverRoot(process.env.INDRZ_BASE_URL ?? '');

const packageDir = resolve(here, '..');

/** True when `target` is `parent` or inside it. */
function isInside(parent, target) {
  const rel = relative(parent, target);
  return rel === '' || (!rel.startsWith('..') && !isAbsolute(rel));
}

const queriesPath = join(packageDir, 'recorded', 'queries.json');
let queries = {};
try {
  queries = JSON.parse(await readFile(queriesPath, 'utf8'));
} catch {
  // No queries file: the defaults below are used.
}

function requireInteger(value, name) {
  if (!Number.isInteger(value)) {
    console.error(`${name} must be an integer`);
    process.exit(1);
  }
  return value;
}
const integers = (list, name) => (list ?? []).map((v) => requireInteger(v, name));
const building = requireInteger(queries.buildingId ?? 1, 'buildingId');
const floor = requireInteger(queries.floorId ?? 1, 'floorId');
const [spaceA = 1, spaceB = 2] = integers(queries.spaceIds, 'spaceIds');
const [poiA = 1, poiB = 2] = integers(queries.poiIds, 'poiIds');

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

const outDir = resolve(packageDir, 'recorded');
if (!isInside(packageDir, outDir)) process.exit(1);
await mkdir(outDir, { recursive: true });

// Independent requests, so they run together; output lines are printed in list order afterwards.
const lines = await Promise.all(
  Object.entries(requests).map(async ([file, path]) => {
    const response = await fetch(new URL(path, apiRoot), { headers });
    const text = await response.text();
    let keys = 'not JSON';
    try {
      const body = JSON.parse(text);
      keys = Array.isArray(body) ? `array of ${body.length}` : Object.keys(body).join(', ');
    } catch {
      // Keep the raw text; the keys column says it was not JSON.
    }
    await writeFile(join(outDir, file), text);
    return `${response.status} ${path} -> ${file}: ${keys}`;
  }),
);
for (const line of lines) console.log(line);
