import type {
  FeatureId,
  LngLat,
  LocalizedString,
  VenueCollection,
  VenueFeature,
} from '@wayfind-sdk/core';
import { localToLngLat } from './local-grid.js';

/** The anchor is mid-ocean on purpose. Harbour Mall and everything in it is invented. */
export const HARBOUR_MALL_ORIGIN: LngLat = [-30, 45];

type Rect = readonly [x1: number, y1: number, x2: number, y2: number];
type Category = 'unit' | 'walkway' | 'restroom' | 'nonpublic';

interface SpaceDef {
  readonly id: string;
  readonly level: 1 | 2;
  readonly rect: Rect;
  readonly category: Category;
  readonly doorX?: number;
  readonly name?: LocalizedString;
  readonly occupant?: { readonly id: string; readonly name: LocalizedString; readonly categories: readonly string[] };
}

/** A mutable position, as GeoJSON geometry types require. */
function at(x: number, y: number): [number, number] {
  const [lng, lat] = localToLngLat(HARBOUR_MALL_ORIGIN, x, y);
  return [lng, lat];
}

function ring(rect: Rect): [number, number][] {
  const [x1, y1, x2, y2] = rect;
  return [at(x1, y1), at(x2, y1), at(x2, y2), at(x1, y2), at(x1, y1)];
}

function occ(id: string, name: LocalizedString, ...categories: string[]): NonNullable<SpaceDef['occupant']> {
  return { id: `occ-${id}`, name, categories };
}

const S = (
  id: string,
  rect: Rect,
  category: Category,
  doorX?: number,
  extra: Pick<SpaceDef, 'name' | 'occupant'> = {},
): SpaceDef => ({ id, level: id.startsWith('l1') ? 1 : 2, rect, category, doorX, ...extra });

const SPACES: readonly SpaceDef[] = [
  S('l1-walkway', [0, 25, 120, 35], 'walkway', undefined, { name: 'Main Concourse' }),
  S('l1-south-hall', [56, 0, 64, 25], 'walkway', undefined, { name: 'South Entrance Hall' }),
  S('l1-n1', [0, 35, 20, 60], 'unit', 10, { occupant: occ('copper-kettle', 'Copper Kettle Café', 'food', 'cafe') }),
  S('l1-n2', [20, 35, 40, 60], 'unit', 30, { occupant: occ('lantern-pharmacy', 'Lantern Pharmacy', 'health', 'pharmacy') }),
  S('l1-n3', [40, 35, 60, 60], 'unit', 50, { occupant: occ('tidewater-books', 'Tidewater Books', 'shopping', 'books') }),
  S('l1-n4', [60, 35, 80, 60], 'unit', 70, { occupant: occ('gull-anchor', 'Gull & Anchor Outfitters', 'shopping', 'clothing') }),
  S('l1-n5', [80, 35, 100, 60], 'restroom', 90, { name: 'Restrooms' }),
  S('l1-n6', [100, 35, 120, 60], 'unit', 110, { occupant: occ('pixel-arcade', 'Pixel Arcade', 'entertainment') }),
  S('l1-s1', [0, 0, 20, 25], 'unit', 10, { occupant: occ('saltline-grocer', 'Saltline Grocer', 'food', 'grocery') }),
  S('l1-s2', [20, 0, 40, 25], 'unit', 30, { occupant: occ('marigold-florist', 'Marigold Florist', 'shopping', 'flowers') }),
  S('l1-s3', [40, 0, 56, 25], 'unit', 50, { occupant: occ('northlight-optics', 'Northlight Optics', 'health', 'eyewear') }),
  S('l1-s4', [64, 0, 80, 25], 'unit', 70, {
    occupant: occ('guest-services', { en: 'Guest Services', fr: 'Service à la clientèle' }, 'services'),
  }),
  S('l1-s5', [80, 0, 100, 25], 'unit', 90, { occupant: occ('foghorn-records', 'Foghorn Records', 'shopping', 'music') }),
  S('l1-s6', [100, 0, 120, 25], 'nonpublic'),
  S('l2-walkway', [20, 25, 100, 35], 'walkway', undefined, { name: 'Upper Gallery' }),
  S('l2-n1', [20, 35, 40, 60], 'unit', 30, { occupant: occ('driftwood-toys', 'Driftwood Toys', 'shopping', 'toys') }),
  S('l2-n2', [40, 35, 60, 60], 'unit', 50, { occupant: occ('compass-travel', 'Compass Travel', 'services', 'travel') }),
  S('l2-n3', [60, 35, 80, 60], 'unit', 70, { occupant: occ('kelp-home', 'Kelp & Co. Home', 'shopping', 'home') }),
  S('l2-n4', [80, 35, 100, 60], 'restroom', 90, { name: 'Restrooms' }),
  S('l2-s1', [20, 0, 60, 25], 'unit', 50, { occupant: occ('quayside-food-court', 'Quayside Food Court', 'food') }),
  S('l2-s2', [60, 0, 100, 25], 'unit', 70, { occupant: occ('starboard-cinema', 'Starboard Cinema', 'entertainment', 'cinema') }),
];

const L1_CONCOURSE_X = [0, 10, 24, 30, 50, 56, 60, 64, 70, 84, 90, 110, 120] as const;
const L2_GALLERY_X = [24, 30, 50, 56, 64, 70, 84, 90] as const;

const ENTRANCES = [
  { id: 'op-west-entrance', x: 0, y: 30, spaceId: 'l1-walkway', name: 'West Parking Entrance' },
  { id: 'op-east-entrance', x: 120, y: 30, spaceId: 'l1-walkway', name: 'East Parking Entrance' },
  { id: 'op-south-entrance', x: 60, y: 0, spaceId: 'l1-south-hall', name: 'South Parking Entrance' },
] as const;

const CONNECTORS = [
  { id: 'conn-stairs', type: 'stairs', x: 24, direction: 'both' },
  { id: 'conn-escalator-up', type: 'escalator', x: 56, direction: 'up' },
  { id: 'conn-escalator-down', type: 'escalator', x: 64, direction: 'down' },
  { id: 'conn-elevator', type: 'elevator', x: 84, direction: 'both' },
] as const;

const levelOf = (spaceId: string): 'level-1' | 'level-2' => (spaceId.startsWith('l1') ? 'level-1' : 'level-2');
const walkwayOf = (spaceId: string): string => (spaceId.startsWith('l1') ? 'l1-walkway' : 'l2-walkway');
const doorSpaces = SPACES.filter((s) => s.doorX !== undefined);
const doorY = (spaceId: string): number => (spaceId.includes('-n') ? 35 : 25);

function levelFeatures(): VenueFeature[] {
  return [
    {
      type: 'Feature',
      geometry: { type: 'Polygon', coordinates: [ring([0, 0, 120, 60])] },
      properties: { kind: 'level', id: 'level-1', ordinal: 0, name: 'Level 1', shortName: 'L1' },
    },
    {
      type: 'Feature',
      geometry: { type: 'Polygon', coordinates: [ring([20, 0, 100, 60])] },
      properties: { kind: 'level', id: 'level-2', ordinal: 1, name: 'Level 2', shortName: 'L2' },
    },
  ];
}

function spaceFeatures(): VenueFeature[] {
  return SPACES.map((s): VenueFeature => ({
    type: 'Feature',
    geometry: { type: 'Polygon', coordinates: [ring(s.rect)] },
    properties: {
      kind: 'space',
      id: s.id,
      levelId: levelOf(s.id),
      category: s.category,
      ...(s.name === undefined ? {} : { name: s.name }),
    },
  }));
}

function openingFeatures(): VenueFeature[] {
  const entrances = ENTRANCES.map((e): VenueFeature => ({
    type: 'Feature',
    geometry: { type: 'Point', coordinates: at(e.x, e.y) },
    properties: { kind: 'opening', id: e.id, levelId: 'level-1', spaceIds: [e.spaceId], entrance: true, name: e.name },
  }));
  const doors = doorSpaces.map((s): VenueFeature => ({
    type: 'Feature',
    geometry: { type: 'Point', coordinates: at(s.doorX ?? 0, doorY(s.id)) },
    properties: { kind: 'opening', id: `op-${s.id}`, levelId: levelOf(s.id), spaceIds: [s.id, walkwayOf(s.id)] },
  }));
  return [...entrances, ...doors];
}

function occupantFeatures(): VenueFeature[] {
  const out: VenueFeature[] = [];
  for (const s of SPACES) {
    if (s.occupant === undefined) continue;
    out.push({
      type: 'Feature',
      geometry: null,
      properties: { kind: 'occupant', id: s.occupant.id, name: s.occupant.name, categories: s.occupant.categories, spaceIds: [s.id] },
    });
  }
  return out;
}

interface NodeDef {
  readonly id: string;
  readonly levelId: 'level-1' | 'level-2';
  readonly x: number;
  readonly y: number;
  readonly spaceId?: string;
  readonly openingId?: string;
}

function nodeDefs(): NodeDef[] {
  const openingAt: Record<number, string> = { 0: 'op-west-entrance', 120: 'op-east-entrance' };
  const l1 = L1_CONCOURSE_X.map((x): NodeDef => ({
    id: `n1-c-${x}`,
    levelId: 'level-1',
    x,
    y: 30,
    ...(openingAt[x] === undefined ? {} : { openingId: openingAt[x] }),
  }));
  const south: NodeDef = { id: 'n1-south-entrance', levelId: 'level-1', x: 60, y: 0, openingId: 'op-south-entrance' };
  const l2 = L2_GALLERY_X.map((x): NodeDef => ({ id: `n2-c-${x}`, levelId: 'level-2', x, y: 30 }));
  const doors = doorSpaces.map((s): NodeDef => ({
    id: `n-${s.id}`,
    levelId: levelOf(s.id),
    x: s.doorX ?? 0,
    y: doorY(s.id),
    spaceId: s.id,
    openingId: `op-${s.id}`,
  }));
  return [...l1, south, ...l2, ...doors];
}

const NODES = nodeDefs();
const NODE_BY_ID = new Map(NODES.map((n) => [n.id, n]));

function nodeFeatures(): VenueFeature[] {
  return NODES.map((n): VenueFeature => ({
    type: 'Feature',
    geometry: { type: 'Point', coordinates: at(n.x, n.y) },
    properties: {
      kind: 'node',
      id: n.id,
      levelId: n.levelId,
      ...(n.spaceId === undefined ? {} : { spaceId: n.spaceId }),
      ...(n.openingId === undefined ? {} : { openingId: n.openingId }),
    },
  }));
}

function edge(from: string, to: string, accessible?: boolean): VenueFeature {
  const a = NODE_BY_ID.get(from);
  const b = NODE_BY_ID.get(to);
  if (a === undefined || b === undefined) throw new Error(`unknown node in edge ${from} -> ${to}`);
  return {
    type: 'Feature',
    geometry: { type: 'LineString', coordinates: [at(a.x, a.y), at(b.x, b.y)] },
    properties: { kind: 'edge', id: `e-${from}--${to}`, from, to, ...(accessible === undefined ? {} : { accessible }) },
  };
}

function chain(ids: readonly string[]): VenueFeature[] {
  return ids.slice(1).map((to, i) => edge(ids[i] as string, to));
}

function edgeFeatures(): VenueFeature[] {
  const l1 = chain(L1_CONCOURSE_X.map((x) => `n1-c-${x}`));
  const l2 = chain(L2_GALLERY_X.map((x) => `n2-c-${x}`));
  const south = edge('n1-south-entrance', 'n1-c-60');
  const doors = doorSpaces.map((s) => {
    const prefix = s.id.startsWith('l1') ? 'n1-c' : 'n2-c';
    return edge(`n-${s.id}`, `${prefix}-${s.doorX ?? 0}`, s.id === 'l1-n6' ? false : undefined);
  });
  return [...l1, south, ...l2, ...doors];
}

function connectorFeatures(): VenueFeature[] {
  return CONNECTORS.map((c): VenueFeature => ({
    type: 'Feature',
    geometry: null,
    properties: { kind: 'connector', id: c.id, type: c.type, nodeIds: [`n1-c-${c.x}`, `n2-c-${c.x}`], direction: c.direction },
  }));
}

export const harbourMall: VenueCollection = {
  type: 'FeatureCollection',
  wayfind: {
    schema: 1,
    id: 'harbour-mall',
    name: 'Harbour Mall',
    defaultLevelId: 'level-1',
    walkingSpeedMps: 1.2,
  },
  features: [
    ...levelFeatures(),
    ...spaceFeatures(),
    ...openingFeatures(),
    ...occupantFeatures(),
    ...nodeFeatures(),
    ...edgeFeatures(),
    ...connectorFeatures(),
  ],
};

/** Named handles used by tests. */
export const harbourMallIds: { readonly [key: string]: FeatureId } = {
  level1: 'level-1',
  level2: 'level-2',
  westEntrance: 'op-west-entrance',
  eastEntrance: 'op-east-entrance',
  southEntrance: 'op-south-entrance',
  concourse1: 'l1-walkway',
  gallery2: 'l2-walkway',
  copperKettle: 'occ-copper-kettle',
  pixelArcade: 'occ-pixel-arcade',
  starboardCinema: 'occ-starboard-cinema',
  nonpublicSpace: 'l1-s6',
  inaccessibleDoorSpace: 'l1-n6',
  stairs: 'conn-stairs',
  escalatorUp: 'conn-escalator-up',
  escalatorDown: 'conn-escalator-down',
  elevator: 'conn-elevator',
};
