import { AdapterError, boundsOf } from '@wayfind-sdk/core';
import type {
  Ext,
  LevelProps,
  LngLat,
  LocalizedString,
  PoiProps,
  SpaceProps,
  VenueCollection,
  VenueFeature,
  VenueMeta,
} from '@wayfind-sdk/core';
import type { MultiPolygon, Polygon } from 'geojson';
import type { IndrzAdapterOptions } from './adapter.js';
import { isRecord, recordsOf } from './http.js';
import type { Rec } from './http.js';
import { looksProjected, toLngLat } from './projection.js';
import type { SourceCrs } from './projection.js';

type Pos = readonly [number, number];
type Ring = Pos[];

const LEVEL_PREFIX = 'level:';
const GEOMETRY_KEYS = ['geometry', 'geom'] as const;

export interface IndrzBuilding {
  readonly id: string;
  readonly name?: string;
}

// ---- Small readers ----

/** A non-negative integer id as digits, from a number or a numeric string. */
export function idText(value: unknown): string | undefined {
  if (typeof value === 'number' && Number.isInteger(value) && value >= 0) return String(value);
  return typeof value === 'string' && /^\d+$/.test(value) ? value : undefined;
}

export function numberOf(value: unknown): number | undefined {
  if (typeof value === 'number') return Number.isFinite(value) ? value : undefined;
  if (typeof value !== 'string' || value.trim() === '') return undefined;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}

export function textOf(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : undefined;
}

export function firstText(record: Rec, keys: readonly string[]): string | undefined {
  for (const key of keys) {
    const found = textOf(record[key]);
    if (found !== undefined) return found;
  }
  return undefined;
}

export function geometryOf(record: Rec): unknown {
  for (const key of GEOMETRY_KEYS) {
    if (isRecord(record[key])) return record[key];
  }
  return undefined;
}

function withoutGeometry(record: Rec): Ext {
  const copy: { [key: string]: unknown } = { ...record };
  for (const key of GEOMETRY_KEYS) delete copy[key];
  return { indrz: copy };
}

/** `level:<floorNum>` */
export function levelIdOf(floorNum: number): string {
  return `${LEVEL_PREFIX}${floorNum}`;
}

/** The floor number inside a level id this adapter made, else `undefined`. */
export function floorNumOfLevelId(levelId: string): number | undefined {
  return levelId.startsWith(LEVEL_PREFIX) ? numberOf(levelId.slice(LEVEL_PREFIX.length)) : undefined;
}

// ---- Geometry ----

function readPosition(value: unknown): Pos | undefined {
  if (!Array.isArray(value)) return undefined;
  const x = numberOf(value[0]);
  const y = numberOf(value[1]);
  return x === undefined || y === undefined ? undefined : [x, y];
}

function readRing(value: unknown): Ring | undefined {
  if (!Array.isArray(value)) return undefined;
  const ring: Pos[] = [];
  for (const raw of value) {
    const position = readPosition(raw);
    if (position === undefined) return undefined;
    ring.push(position);
  }
  const first = ring[0];
  const last = ring[ring.length - 1];
  if (first !== undefined && last !== undefined && (first[0] !== last[0] || first[1] !== last[1])) ring.push(first);
  return ring.length >= 4 ? ring : undefined;
}

function readPolygon(value: unknown): Ring[] | undefined {
  if (!Array.isArray(value) || value.length === 0) return undefined;
  const rings: Ring[] = [];
  for (const raw of value) {
    const ring = readRing(raw);
    if (ring === undefined) return undefined;
    rings.push(ring);
  }
  return rings;
}

function readPolygons(geometry: unknown): Ring[][] | undefined {
  if (!isRecord(geometry)) return undefined;
  if (geometry.type === 'Polygon') {
    const polygon = readPolygon(geometry.coordinates);
    return polygon === undefined ? undefined : [polygon];
  }
  if (geometry.type !== 'MultiPolygon' || !Array.isArray(geometry.coordinates)) return undefined;
  const polygons: Ring[][] = [];
  for (const raw of geometry.coordinates) {
    const polygon = readPolygon(raw);
    if (polygon === undefined) return undefined;
    polygons.push(polygon);
  }
  return polygons.length > 0 ? polygons : undefined;
}

function detectCrs(positions: readonly Pos[]): SourceCrs {
  return positions.some(([x, y]) => looksProjected(x, y)) ? 'EPSG:3857' : 'EPSG:4326';
}

const inRange = ([lng, lat]: LngLat): boolean => Math.abs(lng) <= 180 && Math.abs(lat) <= 90;

/** Reads a Polygon or MultiPolygon in metres or degrees and returns it in WGS84. */
function readAreaGeometry(geometry: unknown): Polygon | MultiPolygon | undefined {
  const polygons = readPolygons(geometry);
  if (polygons === undefined) return undefined;
  const crs = detectCrs(polygons.flat(2));
  const projected = polygons.map((polygon) => polygon.map((ring) => ring.map(([x, y]) => toLngLat(x, y, crs))));
  if (!projected.flat(2).every(inRange)) return undefined;
  const coordinates = projected.map((polygon) => polygon.map((ring) => ring.map((p) => [p[0], p[1]])));
  const [only] = coordinates;
  return only !== undefined && coordinates.length === 1
    ? { type: 'Polygon', coordinates: only }
    : { type: 'MultiPolygon', coordinates };
}

function readPointGeometry(geometry: unknown): LngLat | undefined {
  if (!isRecord(geometry) || geometry.type !== 'Point') return undefined;
  const position = readPosition(geometry.coordinates);
  if (position === undefined) return undefined;
  const point = toLngLat(position[0], position[1], detectCrs([position]));
  return inRange(point) ? point : undefined;
}

function ringArea(ring: readonly (readonly number[])[]): number {
  let sum = 0;
  for (let i = 1; i < ring.length; i++) {
    const a = ring[i - 1] as readonly number[];
    const b = ring[i] as readonly number[];
    sum += (a[0] as number) * (b[1] as number) - (b[0] as number) * (a[1] as number);
  }
  return Math.abs(sum / 2);
}

function largestPolygon(geometry: Polygon | MultiPolygon): Polygon {
  if (geometry.type === 'Polygon') return geometry;
  let best: Polygon | undefined;
  let bestArea = -1;
  for (const coordinates of geometry.coordinates) {
    const area = ringArea(coordinates[0] ?? []);
    if (area > bestArea) {
      bestArea = area;
      best = { type: 'Polygon', coordinates };
    }
  }
  return best ?? { type: 'Polygon', coordinates: [] };
}

function coordinatesOf(geometry: Polygon | MultiPolygon): LngLat[] {
  const rings = geometry.type === 'Polygon' ? geometry.coordinates : geometry.coordinates.flat();
  return rings.flat().map((p) => [p[0] as number, p[1] as number] as const);
}

function rectangleAround(points: readonly LngLat[]): Polygon | undefined {
  if (points.length === 0) return undefined;
  const [w, s, e, n] = boundsOf(points);
  if (w >= e || s >= n) return undefined;
  return {
    type: 'Polygon',
    coordinates: [
      [
        [w, s],
        [e, s],
        [e, n],
        [w, n],
        [w, s],
      ],
    ],
  };
}

// ---- Buildings ----

function readBuildings(buildings: unknown): IndrzBuilding[] {
  const out: IndrzBuilding[] = [];
  for (const record of recordsOf(buildings)) {
    const id = idText(record.id);
    if (id === undefined) continue;
    const name = firstText(record, ['name', 'long_name', 'short_name']);
    out.push(name === undefined ? { id } : { id, name });
  }
  return out;
}

/**
 * The building this venue covers: the configured one, or the only one on the server.
 * @throws AdapterError `bad-response` naming the available ids when the choice is ambiguous.
 */
export function selectBuilding(buildings: unknown, options: Pick<IndrzAdapterOptions, 'buildingId'>): IndrzBuilding {
  const available = readBuildings(buildings);
  const ids = available.map((b) => b.id).join(', ');
  if (options.buildingId !== undefined) {
    const wanted = available.find((b) => b.id === String(options.buildingId));
    if (wanted === undefined) {
      throw new AdapterError('bad-response', `Building ${options.buildingId} not found; available building ids: ${ids}`);
    }
    return wanted;
  }
  const [only] = available;
  if (only === undefined) throw new AdapterError('bad-response', 'The server lists no buildings');
  if (available.length > 1) {
    throw new AdapterError('bad-response', `The server holds several buildings; set buildingId to one of: ${ids}`);
  }
  return only;
}

// ---- Floors ----

interface FloorRecord {
  readonly id: string;
  readonly floorNum: number;
  readonly record: Rec;
}

function readFloorRecords(floors: unknown, buildingId: string): FloorRecord[] {
  const out: FloorRecord[] = [];
  for (const record of recordsOf(floors)) {
    const id = idText(record.id);
    const floorNum = numberOf(record.floor_num);
    const building = idText(record.fk_building);
    if (id === undefined || floorNum === undefined) continue;
    if (building !== undefined && building !== buildingId) continue;
    out.push({ id, floorNum, record });
  }
  return out;
}

/** The floor ids of one building, in server order. The adapter asks for spaces floor by floor. */
export function floorIdsOf(floors: unknown, buildingId: string): string[] {
  return readFloorRecords(floors, buildingId).map((f) => f.id);
}

// ---- Spaces ----

interface SpaceRecord {
  readonly id: string;
  readonly floorNum: number;
  readonly name?: string;
  readonly geometry: Polygon | MultiPolygon;
  readonly record: Rec;
}

function readSpace(record: Rec, fallbackFloor: number | undefined): SpaceRecord | undefined {
  const id = idText(record.id);
  const floorNum = numberOf(record.floor_num) ?? fallbackFloor;
  const geometry = readAreaGeometry(geometryOf(record));
  if (id === undefined || floorNum === undefined || geometry === undefined) return undefined;
  const name = firstText(record, ['short_name', 'long_name', 'room_code', 'name']);
  return name === undefined ? { id, floorNum, geometry, record } : { id, floorNum, name, geometry, record };
}

function readSpaces(responses: readonly unknown[], floors: readonly FloorRecord[]): SpaceRecord[] {
  const seen = new Set<string>();
  const out: SpaceRecord[] = [];
  responses.forEach((response, index) => {
    for (const record of recordsOf(response)) {
      const space = readSpace(record, floors[index]?.floorNum);
      if (space === undefined || seen.has(space.id)) continue;
      seen.add(space.id);
      out.push(space);
    }
  });
  return out;
}

// ---- Levels ----

interface LevelRecord {
  readonly floorNum: number;
  readonly shortName: string;
  readonly geometry: Polygon;
  readonly ext: Ext;
}

function outlineOf(floors: readonly FloorRecord[]): Polygon | undefined {
  let best: Polygon | undefined;
  let bestArea = -1;
  for (const floor of floors) {
    const area = readAreaGeometry(geometryOf(floor.record));
    const polygon = area === undefined ? undefined : largestPolygon(area);
    const size = polygon === undefined ? -1 : ringArea(polygon.coordinates[0] ?? []);
    if (polygon !== undefined && size > bestArea) {
      best = polygon;
      bestArea = size;
    }
  }
  return best;
}

function buildLevelRecord(
  floorNum: number,
  floors: readonly FloorRecord[],
  spaces: readonly SpaceRecord[],
): LevelRecord | undefined {
  const mine = floors.filter((f) => f.floorNum === floorNum);
  const onFloor = spaces.filter((s) => s.floorNum === floorNum);
  const geometry = outlineOf(mine) ?? rectangleAround(onFloor.flatMap((s) => coordinatesOf(s.geometry)));
  if (geometry === undefined) return undefined;
  const first = mine[0];
  const shortName = (first === undefined ? undefined : firstText(first.record, ['short_name', 'name'])) ?? String(floorNum);
  return { floorNum, shortName, geometry, ext: first === undefined ? {} : withoutGeometry(first.record) };
}

/** Rank among the sorted distinct floor numbers, shifted so the floor nearest 0 is ordinal 0. */
function ordinalsOf(floorNums: readonly number[]): Map<number, number> {
  const sorted = [...new Set(floorNums)].sort((a, b) => a - b);
  let zeroIndex = 0;
  sorted.forEach((value, index) => {
    if (Math.abs(value) < Math.abs(sorted[zeroIndex] as number)) zeroIndex = index;
  });
  return new Map(sorted.map((value, index) => [value, index - zeroIndex]));
}

function buildLevels(floors: readonly FloorRecord[], spaces: readonly SpaceRecord[]): LevelRecord[] {
  const distinct = [...new Set([...floors.map((f) => f.floorNum), ...spaces.map((s) => s.floorNum)])];
  const levels: LevelRecord[] = [];
  for (const floorNum of distinct) {
    const level = buildLevelRecord(floorNum, floors, spaces);
    if (level !== undefined) levels.push(level);
  }
  return levels;
}

// ---- POIs ----

function poiName(record: Rec, id: string): LocalizedString {
  const names: { [locale: string]: string } = {};
  const en = textOf(record.name_en);
  const de = textOf(record.name_de);
  const plain = textOf(record.name);
  if (en !== undefined) names.en = en;
  if (de !== undefined) names.de = de;
  if (plain !== undefined) names.und = plain;
  if (Object.keys(names).length === 0) return `POI ${id}`;
  return Object.keys(names).length === 1 && plain !== undefined ? plain : names;
}

function poiCategories(record: Rec): string[] {
  const category = record.category;
  const keys = ['cat_name_en', 'cat_name', 'cat_name_de'];
  const name = isRecord(category) ? firstText(category, keys) : (textOf(category) ?? firstText(record, keys));
  return name === undefined ? [] : [name];
}

interface PoiScope {
  readonly levelIds: ReadonlySet<string>;
  readonly spaceIds: ReadonlySet<string>;
  readonly buildingId: string;
}

function buildPoi(record: Rec, scope: PoiScope): VenueFeature | undefined {
  const id = idText(record.id);
  const floorNum = numberOf(record.floor_num);
  const point = readPointGeometry(geometryOf(record));
  const building = idText(record.fk_building);
  if (id === undefined || floorNum === undefined || point === undefined) return undefined;
  if (building !== undefined && building !== scope.buildingId) return undefined;
  const levelId = levelIdOf(floorNum);
  if (!scope.levelIds.has(levelId)) return undefined;
  const spaceNum = idText(record.space_id);
  const spaceId = spaceNum !== undefined && scope.spaceIds.has(`space:${spaceNum}`) ? `space:${spaceNum}` : undefined;
  const properties: PoiProps = {
    kind: 'poi',
    id: `poi:${id}`,
    levelId,
    name: poiName(record, id),
    categories: poiCategories(record),
    ...(spaceId === undefined ? {} : { spaceId }),
    ext: withoutGeometry(record),
  };
  return { type: 'Feature', geometry: { type: 'Point', coordinates: [point[0], point[1]] }, properties };
}

function buildPois(pois: unknown, scope: PoiScope): VenueFeature[] {
  const seen = new Set<string>();
  const out: VenueFeature[] = [];
  for (const record of recordsOf(pois)) {
    const feature = buildPoi(record, scope);
    if (feature === undefined || seen.has(feature.properties.id)) continue;
    seen.add(feature.properties.id);
    out.push(feature);
  }
  return out;
}

// ---- Assembly ----

function levelFeature(level: LevelRecord, ordinal: number): VenueFeature {
  const properties: LevelProps = {
    kind: 'level',
    id: levelIdOf(level.floorNum),
    ordinal,
    name: level.shortName,
    shortName: level.shortName,
    ext: level.ext,
  };
  return { type: 'Feature', geometry: level.geometry, properties };
}

function spaceFeature(space: SpaceRecord): VenueFeature {
  const properties: SpaceProps = {
    kind: 'space',
    id: `space:${space.id}`,
    levelId: levelIdOf(space.floorNum),
    category: 'other',
    ...(space.name === undefined ? {} : { name: space.name }),
    ext: withoutGeometry(space.record),
  };
  return { type: 'Feature', geometry: space.geometry, properties };
}

function venueMeta(building: IndrzBuilding, options: IndrzAdapterOptions): VenueMeta {
  return {
    schema: 1,
    id: options.venueId ?? `indrz-building-${building.id}`,
    name: options.venueName ?? building.name ?? 'INDRZ venue',
    ...(options.walkingSpeedMps === undefined ? {} : { walkingSpeedMps: options.walkingSpeedMps }),
  };
}

/**
 * Maps the raw responses of the venue endpoints to schema-1 venue GeoJSON. `spaces` holds one
 * response per floor, in the order `floorIdsOf` returns. The result has levels, spaces and POIs only.
 * @throws AdapterError `bad-response` when the building choice is ambiguous.
 */
export function mapVenue(
  input: { buildings: unknown; floors: unknown; spaces: unknown[]; pois: unknown },
  options: IndrzAdapterOptions,
): VenueCollection {
  const building = selectBuilding(input.buildings, options);
  const floors = readFloorRecords(input.floors, building.id);
  const spaces = readSpaces(input.spaces, floors);
  const levels = buildLevels(floors, spaces);
  const ordinals = ordinalsOf(levels.map((l) => l.floorNum));
  const levelIds = new Set(levels.map((l) => levelIdOf(l.floorNum)));
  const kept = spaces.filter((s) => levelIds.has(levelIdOf(s.floorNum)));
  const spaceIds = new Set(kept.map((s) => `space:${s.id}`));
  return {
    type: 'FeatureCollection',
    wayfind: venueMeta(building, options),
    features: [
      ...levels.map((l) => levelFeature(l, ordinals.get(l.floorNum) ?? 0)),
      ...kept.map(spaceFeature),
      ...buildPois(input.pois, { levelIds, spaceIds, buildingId: building.id }),
    ],
  };
}
