#!/usr/bin/env node
// Converts the Greenfield Commons fixture (levels L1 and L2 only) into a SQL file that loads a
// two-floor venue into a private INDRZ staging server's database.
//   node greenfield-to-indrz-sql.mjs [--out load.sql]
// Then, on the staging host:  psql -v ON_ERROR_STOP=1 -f load.sql
//
// Original code. It contains no INDRZ source and no schema dump: the table and column names below
// were read from a running staging database, and the two routing tables it creates are the ones the
// server's routing queries read (a node table with a 3D point per node, an edge table with source,
// target, cost, reverse_cost, floor, floor_name, network_type and a 3D line; a single LineString,
// because the server's point-snapping queries reject a MultiLineString).
//
// What goes in: the two levels, every space on them, one POI per occupant (at its space's centre)
// and one per entrance, and a routing network made of the venue's edges plus its connectors.
// Level P1 (parking) is dropped so the venue has exactly two floors.
//
// Numeric codes written for the routing network's `network_type` (observed in the server's routing
// model and verified by the live run): 0 indoor, 1 stairs, 2 elevator, 3 ramp, 5 escalator.
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const venuePath = join(here, '..', '..', 'fixtures', 'src', 'greenfield-commons', 'venue.json');
const outIndex = process.argv.indexOf('--out');
const outPath = outIndex === -1 ? undefined : process.argv[outIndex + 1];

const KEEP_LEVELS = new Set(['level-l1', 'level-l2']);
const NETWORK_TYPE = { stairs: 1, elevator: 2, ramp: 3, escalator: 5 };
const DEFAULT_CONNECTOR_SECONDS = 20;

const venue = JSON.parse(readFileSync(venuePath, 'utf8'));
const features = venue.features;
const of = (kind) => features.filter((f) => f.properties.kind === kind);
const speed = venue.wayfind.walkingSpeedMps ?? 1.3;

// ---- projection and measures ----
const R = 6378137;
const mx = (lng) => (R * lng * Math.PI) / 180;
const my = (lat) => R * Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360));
const fmt = (n) => Number(n.toFixed(3)).toString();
const xy = ([lng, lat]) => `${fmt(mx(lng))} ${fmt(my(lat))}`;
const ring = (coords) => `(${coords.map(xy).join(',')})`;
const polygonWkt = (rings) => `(${rings.map(ring).join(',')})`;
const text = (s) => `'${String(s).replaceAll("'", "''")}'`;
const en = (name) => (typeof name === 'string' ? name : (name?.en ?? Object.values(name ?? {})[0]));

function metres([lng1, lat1], [lng2, lat2]) {
  const rad = Math.PI / 180;
  const a = Math.sin(((lat2 - lat1) * rad) / 2) ** 2 +
    Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(((lng2 - lng1) * rad) / 2) ** 2;
  return 2 * 6371008.8 * Math.asin(Math.sqrt(a));
}
function lineMetres(coords) {
  let total = 0;
  for (let i = 1; i < coords.length; i += 1) total += metres(coords[i - 1], coords[i]);
  return total;
}
function centre(rings) {
  const outer = rings[0];
  let a = 0, cx = 0, cy = 0;
  for (let i = 0; i < outer.length - 1; i += 1) {
    const [x0, y0] = outer[i];
    const [x1, y1] = outer[i + 1];
    const k = x0 * y1 - x1 * y0;
    a += k; cx += (x0 + x1) * k; cy += (y0 + y1) * k;
  }
  return a === 0 ? outer[0] : [cx / (3 * a), cy / (3 * a)];
}

// ---- levels, floors ----
const levels = of('level').filter((f) => KEEP_LEVELS.has(f.properties.id))
  .sort((p, q) => p.properties.ordinal - q.properties.ordinal);
const floorIdOf = new Map(levels.map((f, i) => [f.properties.id, i + 1]));
const floorNumOf = new Map(levels.map((f) => [f.properties.id, f.properties.ordinal]));
const floorNameOf = new Map(levels.map((f) => [f.properties.id, f.properties.shortName]));

// ---- spaces ----
const occupants = of('occupant');
const spaceNames = new Map();
for (const o of occupants) for (const id of o.properties.spaceIds) {
  if (!spaceNames.has(id)) spaceNames.set(id, en(o.properties.name));
}
const spaces = of('space').filter((f) => floorIdOf.has(f.properties.levelId));
const spaceRow = new Map(spaces.map((f, i) => [f.properties.id, i + 1]));

// ---- network ----
const nodes = of('node').filter((f) => floorIdOf.has(f.properties.levelId));
const vertexOf = new Map(nodes.map((f, i) => [f.properties.id, i + 1]));
const nodeInfo = new Map(nodes.map((f) => [f.properties.id, { pos: f.geometry.coordinates, level: f.properties.levelId }]));
const z = (levelId) => floorNumOf.get(levelId);

const edges = [];
for (const f of of('edge')) {
  const a = nodeInfo.get(f.properties.from);
  const b = nodeInfo.get(f.properties.to);
  if (!a || !b || a.level !== b.level) continue;
  const length = lineMetres(f.geometry.coordinates);
  const cost = length * (f.properties.costFactor ?? 1);
  edges.push({
    source: vertexOf.get(f.properties.from), target: vertexOf.get(f.properties.to),
    cost, reverse: f.properties.oneway ? -1 : cost, level: a.level, type: 0,
    wkt: f.geometry.coordinates.map((c) => `${xy(c)} ${z(a.level)}`).join(','),
  });
}
for (const f of of('connector')) {
  const ends = f.properties.nodeIds.filter((id) => nodeInfo.has(id))
    .sort((p, q) => z(nodeInfo.get(p).level) - z(nodeInfo.get(q).level));
  for (let i = 1; i < ends.length; i += 1) {
    const lower = nodeInfo.get(ends[i - 1]);
    const upper = nodeInfo.get(ends[i]);
    const seconds = f.properties.costS ?? DEFAULT_CONNECTOR_SECONDS;
    const cost = Math.max(seconds * speed, 1);
    const direction = f.properties.direction ?? 'both';
    const down = direction === 'down';
    const [from, to, fromId, toId] = down ? [upper, lower, ends[i], ends[i - 1]] : [lower, upper, ends[i - 1], ends[i]];
    edges.push({
      source: vertexOf.get(fromId), target: vertexOf.get(toId), cost,
      reverse: direction === 'both' ? cost : -1, level: from.level, type: NETWORK_TYPE[f.properties.type],
      wkt: `${xy(from.pos)} ${z(from.level)},${xy(to.pos)} ${z(to.level)}`,
    });
  }
}

// ---- POIs ----
const categoryIds = new Map();
const categoryId = (name) => {
  if (!categoryIds.has(name)) categoryIds.set(name, categoryIds.size + 1);
  return categoryIds.get(name);
};
const pois = [];
for (const o of occupants) {
  const space = spaces.find((s) => s.properties.id === o.properties.spaceIds[0]);
  if (!space) continue;
  const rings = space.geometry.type === 'Polygon' ? space.geometry.coordinates : space.geometry.coordinates[0];
  pois.push({
    name: en(o.properties.name), category: o.properties.categories[0] ?? 'other',
    level: space.properties.levelId, point: centre(rings),
  });
}
for (const f of of('opening')) {
  if (!f.properties.entrance || !floorIdOf.has(f.properties.levelId)) continue;
  pois.push({ name: en(f.properties.name) ?? f.properties.id, category: 'entrance', level: f.properties.levelId, point: f.geometry.coordinates });
}
for (const p of pois) categoryId(p.category);

// ---- SQL ----
const sql = [];
const out = (s) => sql.push(s);

out('-- Generated by greenfield-to-indrz-sql.mjs from the Greenfield Commons fixture (CC0). Staging data only.');
out('BEGIN;');
out('DROP TABLE IF EXISTS geodata.networklines_3857;');
out('DROP TABLE IF EXISTS geodata.networklines_3857_vertices_pgr;');
out('CREATE TABLE geodata.networklines_3857 (id integer PRIMARY KEY, source integer, target integer, cost double precision, reverse_cost double precision, floor double precision, floor_name varchar(50), network_type integer, geom geometry(LineStringZ, 3857));');
out('CREATE TABLE geodata.networklines_3857_vertices_pgr (id bigint PRIMARY KEY, the_geom geometry(PointZ, 3857), cnt integer, chk integer, ein integer, eout integer);');
for (const t of ['poi_manager_poi', 'poi_manager_poicategory', 'buildings_buildingfloorspace', 'buildings_buildingfloor', 'buildings_building', 'campus_campus', 'organizations_organization']) {
  out(`DELETE FROM django.${t};`);
}
out(`INSERT INTO django.organizations_organization (id, name, city, country) VALUES (1, 'Greenfield Commons Staging', 'Greenfield', 'Nowhere');`);
out(`INSERT INTO django.campus_campus (id, name, description, fk_organization_id, sort_order) VALUES (1, 'Greenfield Commons', 'Invented venue, CC0', 1, 1);`);
const outline = features.find((f) => f.properties.kind === 'level' && f.properties.id === 'level-l1');
const mid = centre(outline.geometry.coordinates);
out(`INSERT INTO django.buildings_building (id, name, building_name, num_floors, organization_id, campus_id, geom) VALUES (1, 'GFC', 'Greenfield Commons', ${levels.length}, 1, 1, ST_SetSRID(ST_MakePoint(${xy(mid).replace(' ', ',')}), 3857));`);
for (const f of levels) {
  const id = floorIdOf.get(f.properties.id);
  const poly = polygonWkt(f.geometry.coordinates);
  out(`INSERT INTO django.buildings_buildingfloor (id, short_name, long_name, floor_name, floor_num, vertical_order, fk_building_id, geom) VALUES (${id}, ${text(f.properties.shortName)}, ${text(en(f.properties.name))}, ${text(f.properties.shortName)}, ${f.properties.ordinal}, ${f.properties.ordinal}, 1, ST_SetSRID(ST_GeomFromText('MULTIPOLYGON(${poly})'), 3857));`);
}
for (const f of spaces) {
  const p = f.properties;
  const polys = f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates;
  const wkt = `MULTIPOLYGON(${polys.map(polygonWkt).join(',')})`;
  const name = spaceNames.get(p.id) ?? en(p.name) ?? p.id;
  out(`INSERT INTO django.buildings_buildingfloorspace (id, short_name, long_name, room_code, room_description, floor_num, floor_name, fk_building_id, fk_building_floor_id, geom) VALUES (${spaceRow.get(p.id)}, ${text(name)}, ${text(name)}, ${text(p.id)}, ${text(p.category)}, ${z(p.levelId)}, ${text(floorNameOf.get(p.levelId))}, 1, ${floorIdOf.get(p.levelId)}, ST_SetSRID(ST_GeomFromText('${wkt}'), 3857));`);
}
let lft = 1;
for (const [name, id] of categoryIds) {
  out(`INSERT INTO django.poi_manager_poicategory (id, cat_name, cat_name_en, enabled, lft, rght, tree_id, level, sort_order) VALUES (${id}, ${text(name)}, ${text(name)}, true, ${lft}, ${lft + 1}, ${id}, 0, ${id});`);
}
pois.forEach((p, i) => {
  out(`INSERT INTO django.poi_manager_poi (id, name, name_en, floor_num, floor_name, floor_id, category_id, enabled, geom) VALUES (${i + 1}, ${text(p.name)}, ${text(p.name)}, ${z(p.level)}, ${text(floorNameOf.get(p.level))}, ${floorIdOf.get(p.level)}, ${categoryId(p.category)}, true, ST_SetSRID(ST_GeomFromText('MULTIPOINT((${xy(p.point)}))'), 3857));`);
});
for (const f of nodes) {
  const id = vertexOf.get(f.properties.id);
  out(`INSERT INTO geodata.networklines_3857_vertices_pgr (id, the_geom) VALUES (${id}, ST_SetSRID(ST_MakePoint(${xy(f.geometry.coordinates).replace(' ', ',')}, ${z(f.properties.levelId)}), 3857));`);
}
edges.forEach((e, i) => {
  out(`INSERT INTO geodata.networklines_3857 (id, source, target, cost, reverse_cost, floor, floor_name, network_type, geom) VALUES (${i + 1}, ${e.source}, ${e.target}, ${fmt(e.cost)}, ${fmt(e.reverse)}, ${z(e.level)}, ${text(floorNameOf.get(e.level))}, ${e.type}, ST_SetSRID(ST_GeomFromText('LINESTRING Z(${e.wkt})'), 3857));`);
});
out('COMMIT;');
out('ANALYZE;');

const body = `${sql.join('\n')}\n`;
if (outPath) writeFileSync(outPath, body);
else process.stdout.write(body);
console.error(`floors ${levels.length}, spaces ${spaces.length}, pois ${pois.length}, categories ${categoryIds.size}, vertices ${nodes.length}, edges ${edges.length}`);
