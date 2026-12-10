/// <reference types="node" />
import { writeFileSync } from 'node:fs';
import type { LocalizedString, VenueCollection, VenueFeature } from '@wayfind-sdk/core';
import { localToLngLat } from '../local-grid.js';
import { GREENFIELD_COMMONS_BEARING, GREENFIELD_COMMONS_ORIGIN } from './constants.js';
import {
  ATRIUM, CONCOURSE_STOPS, CONCOURSE_Y, CONNECTORS, EDGE_CHAINS, EXTRA_NODES, FIXED_SPACES, FOOD_COURT,
  KIOSKS, frontOf, rows,
  type HoursKey, type LevelKey, type NodeDef, type Rect, type SpaceDef,
} from './layout.js';

type Pos = [number, number];
type Hours = Record<string, [string, string] | null>;

const LEVEL_IDS: Record<LevelKey, string> = { p1: 'level-p1', l1: 'level-l1', l2: 'level-l2' };
const DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const;
const DAY_HOURS: Record<HoursKey, { weekday: [string, string]; sunday: [string, string]; closedMon: boolean }> = {
  retail: { weekday: ['10:00', '21:00'], sunday: ['11:00', '18:00'], closedMon: false },
  closedMon: { weekday: ['10:00', '20:00'], sunday: ['11:00', '17:00'], closedMon: true },
  food: { weekday: ['08:00', '22:00'], sunday: ['09:00', '21:00'], closedMon: false },
  anchor: { weekday: ['09:00', '21:00'], sunday: ['10:00', '19:00'], closedMon: false },
};

function hoursFor(key: HoursKey): Hours {
  const h = DAY_HOURS[key];
  return Object.fromEntries(
    DAYS.map((d) => [d, d === 'sun' ? h.sunday : d === 'mon' && h.closedMon ? null : h.weekday]),
  );
}

const at = (x: number, y: number): Pos => {
  const [lng, lat] = localToLngLat(GREENFIELD_COMMONS_ORIGIN, x, y, GREENFIELD_COMMONS_BEARING);
  return [lng, lat];
};

function ring(rect: Rect): Pos[] {
  const [x1, y1, x2, y2] = rect;
  return [at(x1, y1), at(x2, y1), at(x2, y2), at(x1, y2), at(x1, y1)];
}

const reversed = (points: Pos[]): Pos[] => [...points].reverse();

/** A localised name; plain strings stay plain. */
const nameOf = (n: string | { readonly en: string; readonly fr: string }): LocalizedString =>
  typeof n === 'string' ? n : { en: n.en, fr: n.fr };

function rowSpaces(): SpaceDef[] {
  return rows().flatMap((row) => {
    let x = row.x0;
    return row.items.map((item): SpaceDef => {
      const rect: Rect = [x, row.y0, x + item.w, row.y1];
      const door = { x: x + item.w / 2, y: row.front, front: frontOf(row.level, x + item.w / 2) };
      x += item.w;
      const id = `sp-${item.slug}`;
      if (item.restroom) return { id, level: row.level, rect, category: 'restroom', name: item.name, door };
      const occ = { slug: item.slug, name: item.name, cats: item.cats, traffic: item.traffic, hours: item.hours };
      return { id, level: row.level, rect, category: 'unit', occ, door };
    });
  });
}

const SPACES: readonly SpaceDef[] = [...FIXED_SPACES, ...rowSpaces(), ...KIOSKS, ...FOOD_COURT];
const DOORED = SPACES.filter((s) => s.door !== undefined);

const chainId = (level: 'l1' | 'l2', x: number): string => `c${level.slice(1)}-${x}`;

/** Concourse stops on one level: every default-linked door plus the fixed landings. */
function stopsOf(level: 'l1' | 'l2'): number[] {
  const doors = DOORED.filter((s) => s.level === level && s.door?.link === undefined).map((s) => s.door?.x ?? 0);
  return [...new Set([...doors, ...CONCOURSE_STOPS[level]])].sort((a, b) => a - b);
}

/** A level's concourse is one run on L1, and two galleries split by the void on L2. */
function runsOf(level: 'l1' | 'l2'): number[][] {
  const xs = stopsOf(level);
  if (level === 'l1') return [xs];
  return [xs.filter((x) => x < ATRIUM[0] + 12), xs.filter((x) => x > ATRIUM[2] - 12)];
}

function allNodes(): NodeDef[] {
  const chain = (['l1', 'l2'] as const).flatMap((level) =>
    runsOf(level).flat().map((x): NodeDef => ({ id: chainId(level, x), level, x, y: CONCOURSE_Y })),
  );
  const extraIds = new Set(EXTRA_NODES.map((n) => n.id));
  const doors = DOORED.map((s): NodeDef => ({
    id: `n-${s.id}`, level: s.level, x: s.door?.x ?? 0, y: s.door?.y ?? 0, spaceId: s.id, openingId: `op-${s.id}`,
  }));
  return [...chain.filter((n) => !extraIds.has(n.id)), ...EXTRA_NODES, ...doors];
}

const NODES = allNodes();
const NODE_BY_ID = new Map(NODES.map((n) => [n.id, n]));

function edge(from: string, to: string): VenueFeature {
  const a = NODE_BY_ID.get(from);
  const b = NODE_BY_ID.get(to);
  if (a === undefined || b === undefined) throw new Error(`unknown node in edge ${from} -> ${to}`);
  return {
    type: 'Feature',
    geometry: { type: 'LineString', coordinates: [at(a.x, a.y), at(b.x, b.y)] },
    properties: { kind: 'edge', id: `e-${from}--${to}`, from, to },
  };
}

const links = (ids: readonly string[]): VenueFeature[] => ids.slice(1).map((to, i) => edge(ids[i] as string, to));

function edgeFeatures(): VenueFeature[] {
  const runs = (['l1', 'l2'] as const).flatMap((level) =>
    runsOf(level).flatMap((xs) => links(xs.map((x) => chainId(level, x)))),
  );
  const doors = DOORED.map((s) => {
    const door = s.door;
    const level = s.level === 'l2' ? 'l2' : 'l1';
    return edge(`n-${s.id}`, door?.link ?? chainId(level, door?.x ?? 0));
  });
  return [...runs, ...doors, ...EDGE_CHAINS.flatMap(links)];
}

function levelFeatures(): VenueFeature[] {
  const defs: readonly [LevelKey, number, string, string, Rect, Rect?][] = [
    ['p1', -1, 'Parking', 'P1', [0, 0, 90, 90]],
    ['l1', 0, 'Ground Level', 'L1', [0, 0, 180, 90]],
    ['l2', 1, 'Upper Level', 'L2', [0, 0, 180, 90], ATRIUM],
  ];
  return defs.map(([key, ordinal, name, shortName, outer, hole]): VenueFeature => ({
    type: 'Feature',
    geometry: { type: 'Polygon', coordinates: [ring(outer), ...(hole === undefined ? [] : [reversed(ring(hole))])] },
    properties: { kind: 'level', id: LEVEL_IDS[key], ordinal, name, shortName },
  }));
}

function spaceFeatures(): VenueFeature[] {
  return SPACES.map((s): VenueFeature => ({
    type: 'Feature',
    geometry: { type: 'Polygon', coordinates: [ring(s.rect)] },
    properties: {
      kind: 'space', id: s.id, levelId: LEVEL_IDS[s.level], category: s.category,
      ...(s.name === undefined ? {} : { name: nameOf(s.name) }),
    },
  }));
}

const ENTRANCES = [
  { id: 'op-north-entrance', node: 'n-l1-north-entrance', space: 'sp-l1-north-vestibule', name: 'North Entrance' },
  { id: 'op-east-entrance', node: 'c1-180', space: 'sp-l1-concourse-east', name: 'East Entrance' },
  { id: 'op-transit-plaza', node: 'n-l1-transit-plaza', space: 'sp-l1-transit-plaza', name: 'Transit Plaza' },
] as const;

function openingFeatures(): VenueFeature[] {
  const entrances = ENTRANCES.map((e): VenueFeature => {
    const n = NODE_BY_ID.get(e.node);
    return {
      type: 'Feature',
      geometry: { type: 'Point', coordinates: at(n?.x ?? 0, n?.y ?? 0) },
      properties: { kind: 'opening', id: e.id, levelId: 'level-l1', spaceIds: [e.space], entrance: true, name: e.name },
    };
  });
  const doors = DOORED.map((s): VenueFeature => ({
    type: 'Feature',
    geometry: { type: 'Point', coordinates: at(s.door?.x ?? 0, s.door?.y ?? 0) },
    properties: { kind: 'opening', id: `op-${s.id}`, levelId: LEVEL_IDS[s.level], spaceIds: [s.id, s.door?.front ?? ''] },
  }));
  return [...entrances, ...doors];
}

function occupantFeatures(): VenueFeature[] {
  return SPACES.flatMap((s): VenueFeature[] => {
    const o = s.occ;
    if (o === undefined) return [];
    return [{
      type: 'Feature',
      geometry: null,
      properties: {
        kind: 'occupant', id: `occ-${o.slug}`, name: nameOf(o.name), categories: [...o.cats], spaceIds: [s.id],
        ext: { greenfield: { traffic: o.traffic, hours: hoursFor(o.hours) } },
      },
    }];
  });
}

function nodeFeatures(): VenueFeature[] {
  const openings = new Map<string, string>(ENTRANCES.map((e) => [e.node, e.id]));
  return NODES.map((n): VenueFeature => {
    const openingId = n.openingId ?? openings.get(n.id);
    return {
      type: 'Feature',
      geometry: { type: 'Point', coordinates: at(n.x, n.y) },
      properties: {
        kind: 'node', id: n.id, levelId: LEVEL_IDS[n.level],
        ...(n.spaceId === undefined ? {} : { spaceId: n.spaceId }),
        ...(openingId === undefined ? {} : { openingId }),
      },
    };
  });
}

function connectorFeatures(): VenueFeature[] {
  return CONNECTORS.map((c): VenueFeature => ({
    type: 'Feature',
    geometry: null,
    properties: {
      kind: 'connector', id: c.id, type: c.type, nodeIds: [...c.nodeIds], direction: c.direction,
      accessible: c.type === 'elevator', name: nameOf(c.name),
    },
  }));
}

/** Generates the whole venue from the layout tables. Deterministic. */
export function buildGreenfieldCommons(): VenueCollection {
  return {
    type: 'FeatureCollection',
    wayfind: {
      schema: 1,
      id: 'greenfield-commons',
      name: 'Greenfield Commons',
      defaultLevelId: 'level-l1',
      walkingSpeedMps: 1.3,
      attribution: 'Invented venue data, CC0',
    },
    features: [
      ...levelFeatures(), ...spaceFeatures(), ...openingFeatures(), ...occupantFeatures(),
      ...nodeFeatures(), ...edgeFeatures(), ...connectorFeatures(),
    ],
  };
}

/** Serialised exactly as committed in venue.json. */
export const greenfieldCommonsJson = (): string => `${JSON.stringify(buildGreenfieldCommons(), null, 2)}\n`;

// `npm run build:venue` defines GF_OUT at bundle time; under tests it is undefined and nothing is written.
const out = process.env.GF_OUT;
if (out !== undefined) writeFileSync(out, greenfieldCommonsJson());
