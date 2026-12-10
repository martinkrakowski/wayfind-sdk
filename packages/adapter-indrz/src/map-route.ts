import { lineLengthM } from '@wayfind-sdk/core';
import type {
  ConnectorHop,
  ConnectorType,
  LngLat,
  ResolvedEndpoint,
  RouteResult,
  RouteSegment,
} from '@wayfind-sdk/core';
import { isRecord } from './http.js';
import type { Rec } from './http.js';
import { levelIdOf, numberOf } from './map-venue.js';
import { toLngLat } from './projection.js';
import type { SourceCrs } from './projection.js';

/** Where a leg starts or ends, as the caller named it. */
export interface MapRouteEndpoint {
  /** The id the caller used (`space:12`), or `indrz:point` for a bare point. */
  readonly nodeId: string;
  readonly featureId?: string;
}

export interface MapRouteContext {
  readonly accessible: boolean;
  /** Position of this leg in a chained route; part of the connector ids. */
  readonly legIndex: number;
  readonly origin: MapRouteEndpoint;
  readonly destination: MapRouteEndpoint;
  readonly walkingSpeedMps: number;
  readonly networkTypeMap?: Readonly<Record<string, ConnectorType>>;
  /** CRS of the response geometry. Default 'EPSG:3857'. */
  readonly routeGeometryCrs?: SourceCrs;
}

/**
 * What each `network_type` value means on the server, from its routing model: 1 stairs, 2 elevator,
 * 3 ramp, 5 escalator. The values 11, 22, 33 and 55 mean the same without a floor change. A caller's
 * `networkTypeMap` wins over these.
 */
const DEFAULT_NETWORK_TYPES: Readonly<Record<string, ConnectorType>> = {
  '1': 'stairs',
  '2': 'elevator',
  '3': 'ramp',
  '5': 'escalator',
};

/** Field names that may carry the server's walk time, in seconds. Verify against a live instance. */
const WALK_TIME_FIELDS = ['walk_time', 'route_time'] as const;
const MAX_MESSAGE_CHARS = 200;

interface Part {
  readonly floor: number;
  readonly coordinates: LngLat[];
  readonly networkType?: string;
}

interface Draft {
  readonly floor: number;
  readonly coordinates: LngLat[];
  readonly firstType?: string;
  lastType?: string;
}

type Failure = Extract<RouteResult, { ok: false }>;

function failure(reason: Failure['reason'], message: string): Failure {
  return { ok: false, reason, message };
}

// ---- Error bodies ----

function describeError(body: Rec): string {
  const parts = [body.error, body.reason].filter((v): v is string => typeof v === 'string' && v !== '');
  return parts.join(': ').slice(0, MAX_MESSAGE_CHARS) || 'the server reported an error';
}

function errorResult(body: Rec): Failure {
  const text = describeError(body);
  const lower = text.toLowerCase();
  if (lower.includes('no poi found') || lower.includes('no space found')) {
    return failure('unknown-endpoint', `The server does not know an endpoint: ${text}`);
  }
  return failure('no-route', `The server found no route: ${text}`);
}

// ---- Geometry ----

function readLines(geometry: unknown): unknown[] | undefined {
  if (!isRecord(geometry) || !Array.isArray(geometry.coordinates)) return undefined;
  if (geometry.type === 'LineString') return [geometry.coordinates];
  return geometry.type === 'MultiLineString' ? geometry.coordinates : undefined;
}

function readCoordinates(line: unknown, crs: SourceCrs): LngLat[] | undefined {
  if (!Array.isArray(line)) return undefined;
  const out: LngLat[] = [];
  for (const raw of line) {
    const x = Array.isArray(raw) ? numberOf(raw[0]) : undefined;
    const y = Array.isArray(raw) ? numberOf(raw[1]) : undefined;
    if (x === undefined || y === undefined) return undefined;
    out.push(toLngLat(x, y, crs));
  }
  return out;
}

function appendCoordinates(target: LngLat[], extra: readonly LngLat[]): void {
  for (const point of extra) {
    const last = target.at(-1);
    if (last?.[0] !== point[0] || last[1] !== point[1]) target.push(point);
  }
}

/** One feature becomes one part, or `undefined` when it is not a route line (a marker, say). */
function readPart(feature: unknown, crs: SourceCrs): Part | 'invalid' | undefined {
  if (!isRecord(feature)) return 'invalid';
  const lines = readLines(feature.geometry);
  if (lines === undefined) return undefined;
  const props = isRecord(feature.properties) ? feature.properties : {};
  const floor = numberOf(props.floor);
  if (floor === undefined) return 'invalid';
  const coordinates: LngLat[] = [];
  for (const line of lines) {
    const read = readCoordinates(line, crs);
    if (read === undefined) return 'invalid';
    appendCoordinates(coordinates, read);
  }
  const networkType = props.network_type;
  const type = typeof networkType === 'string' || typeof networkType === 'number' ? String(networkType) : undefined;
  return type === undefined ? { floor, coordinates } : { floor, coordinates, networkType: type };
}

const gap = (a: LngLat, b: LngLat): number => Math.hypot(a[0] - b[0], a[1] - b[1]);

/**
 * The server returns route features in travel order but draws each one as it is stored, so a line
 * walked backwards comes out reversed. Turns every line to meet the one before it; the first is
 * turned to meet the second.
 */
function orient(parts: readonly Part[]): Part[] {
  const out: Part[] = [];
  parts.forEach((part, index) => {
    const head = part.coordinates[0] as LngLat;
    const tail = part.coordinates.at(-1) as LngLat;
    const before = out.at(-1)?.coordinates.at(-1);
    const after = parts[index + 1]?.coordinates;
    let reverse = false;
    if (before !== undefined) {
      reverse = gap(head, before) > gap(tail, before);
    } else if (after !== undefined) {
      const near = (p: LngLat): number => Math.min(gap(p, after[0] as LngLat), gap(p, after.at(-1) as LngLat));
      reverse = near(head) < near(tail);
    }
    out.push(reverse ? { ...part, coordinates: [...part.coordinates].reverse() } : part);
  });
  return out;
}

function readParts(features: readonly unknown[], crs: SourceCrs): Part[] | undefined {
  const parts: Part[] = [];
  for (const feature of features) {
    const part = readPart(feature, crs);
    if (part === 'invalid') return undefined;
    if (part !== undefined && part.coordinates.length > 0) parts.push(part);
  }
  return orient(parts);
}

// ---- Segments ----

function groupDrafts(parts: readonly Part[]): Draft[] {
  const drafts: Draft[] = [];
  for (const part of parts) {
    const current = drafts.at(-1);
    if (current !== undefined && current.floor === part.floor) {
      appendCoordinates(current.coordinates, part.coordinates);
      if (part.networkType !== undefined) current.lastType = part.networkType;
      continue;
    }
    const draft: Draft = part.networkType === undefined
      ? { floor: part.floor, coordinates: [...part.coordinates] }
      : { floor: part.floor, coordinates: [...part.coordinates], firstType: part.networkType, lastType: part.networkType };
    drafts.push(draft);
  }
  return drafts;
}

function hopType(from: Draft, to: Draft, context: MapRouteContext): ConnectorType {
  const map = { ...DEFAULT_NETWORK_TYPES, ...context.networkTypeMap };
  for (const candidate of [from.lastType, to.firstType]) {
    if (candidate !== undefined && Object.hasOwn(map, candidate)) {
      const mapped = map[candidate];
      if (mapped !== undefined) return mapped;
    }
  }
  return context.accessible ? 'elevator' : 'stairs';
}

function toSegments(drafts: readonly Draft[], context: MapRouteContext): RouteSegment[] {
  return drafts.map((draft, index) => {
    const next = drafts[index + 1];
    const base = {
      levelId: levelIdOf(draft.floor),
      coordinates: draft.coordinates,
      distanceM: lineLengthM(draft.coordinates),
    };
    if (next === undefined) return base;
    const exitVia: ConnectorHop = {
      connectorId: `indrz:transfer:${context.legIndex}:${index}`,
      type: hopType(draft, next, context),
      toLevelId: levelIdOf(next.floor),
      durationS: 0,
    };
    return { ...base, exitVia };
  });
}

// ---- Duration ----

function serverWalkTimeS(response: Rec): number | undefined {
  const info = isRecord(response.route_info) ? response.route_info : {};
  for (const source of [info, response]) {
    for (const field of WALK_TIME_FIELDS) {
      const value = numberOf(source[field]);
      if (value !== undefined && value > 0) return value;
    }
  }
  return undefined;
}

function resolved(end: MapRouteEndpoint, levelId: string, point: LngLat): ResolvedEndpoint {
  const base = { point: { position: point, levelId }, nodeId: end.nodeId, snapDistanceM: 0 };
  return end.featureId === undefined ? base : { ...base, featureId: end.featureId };
}

/**
 * Maps one directions response to a one-leg route. Never throws: an error body or an unreadable
 * response becomes a failure result.
 */
export function mapRoute(response: unknown, context: MapRouteContext): RouteResult {
  if (!isRecord(response)) return failure('provider-error', 'Route response was not a JSON object');
  if (Object.hasOwn(response, 'error')) return errorResult(response);
  const features = Array.isArray(response.features) ? response.features : undefined;
  if (features === undefined) return failure('provider-error', 'Route response has no features list');
  const parts = readParts(features, context.routeGeometryCrs ?? 'EPSG:3857');
  if (parts === undefined) return failure('provider-error', 'Route response has a line without a floor or valid coordinates');
  const segments = toSegments(groupDrafts(parts), context);
  const first = segments[0];
  const last = segments.at(-1);
  const start = first?.coordinates[0];
  const end = last?.coordinates.at(-1);
  if (first === undefined || last === undefined || start === undefined || end === undefined) {
    return failure('no-route', 'The server returned a route with no geometry');
  }
  const distanceM = segments.reduce((sum, s) => sum + s.distanceM, 0);
  const durationS = serverWalkTimeS(response) ?? distanceM / context.walkingSpeedMps;
  // The server's step-free option leaves out stairs only, so an escalator can still be on the route.
  const stepFree = context.accessible && !segments.some((s) => s.exitVia?.type === 'stairs' || s.exitVia?.type === 'escalator');
  const leg = {
    origin: resolved(context.origin, first.levelId, start),
    destination: resolved(context.destination, last.levelId, end),
    segments,
    distanceM,
    durationS,
    stepFree,
  };
  const levelIds = segments.map((s) => s.levelId).filter((id, i, all) => all.indexOf(id) === i);
  return { ok: true, route: { legs: [leg], distanceM, durationS, stepFree, levelIds } };
}
