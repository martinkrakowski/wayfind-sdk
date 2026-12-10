import type { LevelId, LngLat, Maneuver, Route, RouteSegment, Venue, VenuePoint } from '@wayfind-sdk/core';
import type { MapLike, VenueMapController, VenueTheme } from '../src/types.js';
import { defaultTheme } from '../src/theme.js';

export interface FakeSource {
  spec: unknown;
  data: unknown;
  setData(data: unknown): void;
}

/** A minimal recording map: just what the route overlay and camera helpers call. */
export class RouteFakeMap {
  sources = new Map<string, FakeSource>();
  layers = new Map<string, Record<string, unknown>>();
  calls: Array<{ method: string; args: unknown[] }> = [];
  maxPitch = 85;

  addSource(id: string, spec: unknown): void {
    const source: FakeSource = {
      spec,
      data: (spec as { data?: unknown }).data,
      setData: (data) => {
        source.data = data;
      },
    };
    this.sources.set(id, source);
  }
  getSource(id: string): FakeSource | undefined {
    return this.sources.get(id);
  }
  removeSource(id: string): void {
    this.sources.delete(id);
  }
  addLayer(layer: unknown): void {
    this.layers.set((layer as { id: string }).id, layer as Record<string, unknown>);
  }
  getLayer(id: string): unknown {
    return this.layers.get(id);
  }
  removeLayer(id: string): void {
    this.layers.delete(id);
  }
  setFilter(id: string, filter: unknown): void {
    const layer = this.layers.get(id);
    if (layer) layer.filter = filter;
  }
  fitBounds(bounds: unknown, options?: Record<string, unknown>): void {
    this.calls.push({ method: 'fitBounds', args: [bounds, options] });
  }
  easeTo(options: Record<string, unknown>): void {
    this.calls.push({ method: 'easeTo', args: [options] });
  }
  getMaxPitch(): number {
    return this.maxPitch;
  }
}

type LevelListener = (event: { levelId: LevelId; previous: LevelId }) => void;

export class RouteFakeController {
  readonly map: RouteFakeMap = new RouteFakeMap();
  readonly theme: VenueTheme = defaultTheme;
  levelListeners = new Set<LevelListener>();
  levelId: LevelId;
  readonly venue: Venue;

  constructor(venue: unknown = {}, levelId: LevelId = 'L0') {
    this.venue = venue as Venue;
    this.levelId = levelId;
  }
  getLevel(): LevelId {
    return this.levelId;
  }
  setLevel(levelId: LevelId): void {
    const previous = this.levelId;
    this.levelId = levelId;
    for (const listener of Array.from(this.levelListeners)) listener({ levelId, previous });
  }
  on(type: string, handler: LevelListener): () => void {
    if (type !== 'levelchange') return () => undefined;
    this.levelListeners.add(handler);
    return () => this.levelListeners.delete(handler);
  }
  asController(): VenueMapController {
    return this as unknown as VenueMapController;
  }
  asMap(): MapLike {
    return this.map as unknown as MapLike;
  }
}

/** About 11.1 m per 0.0001 degree of latitude. */
export const STEP = 0.0001;

export function segment(levelId: LevelId, coordinates: LngLat[], distanceM: number, toLevelId?: LevelId): RouteSegment {
  return {
    levelId,
    coordinates,
    distanceM,
    ...(toLevelId ? { exitVia: { connectorId: 'c1', type: 'elevator' as const, toLevelId, durationS: 20 } } : {}),
  };
}

function endpoint(position: LngLat, levelId: LevelId) {
  return { point: { position, levelId }, nodeId: 'n', snapDistanceM: 0 };
}

/** One leg: L0 line of two 11.1 m steps, a lift to L1, then a one-step line on L1. */
export function twoLevelRoute(): Route {
  const first = segment('L0', [[0, 0], [0, STEP], [0, 2 * STEP]], 22.24, 'L1');
  const second = segment('L1', [[0, 2 * STEP], [STEP, 2 * STEP]], 11.12);
  return {
    legs: [
      {
        origin: endpoint([0, 0], 'L0'),
        destination: endpoint([STEP, 2 * STEP], 'L1'),
        segments: [first, second],
        distanceM: 33.36,
        durationS: 60,
        stepFree: true,
      },
    ],
    distanceM: 33.36,
    durationS: 60,
    stepFree: true,
    levelIds: ['L0', 'L1'],
  };
}

export function maneuver(at: VenuePoint, extra: { before?: number; after?: number } = {}): Maneuver {
  return {
    type: 'depart',
    at,
    distanceBeforeM: 0,
    offsetM: 0,
    ...(extra.before !== undefined ? { bearingBeforeDeg: extra.before } : {}),
    ...(extra.after !== undefined ? { bearingAfterDeg: extra.after } : {}),
  };
}
