import { distanceM, lineLengthM } from '@wayfind-sdk/core';
import type { LevelId, LngLat, Route } from '@wayfind-sdk/core';

const DEG = Math.PI / 180;
const M_PER_DEG = 6371008.8 * DEG;
const FILLET_STEPS = 6;

type Xy = readonly [x: number, y: number];

function toLocal(origin: LngLat, p: LngLat): Xy {
  return [(p[0] - origin[0]) * Math.cos(origin[1] * DEG) * M_PER_DEG, (p[1] - origin[1]) * M_PER_DEG];
}

function fromLocal(origin: LngLat, p: Xy): LngLat {
  return [origin[0] + p[0] / (Math.cos(origin[1] * DEG) * M_PER_DEG), origin[1] + p[1] / M_PER_DEG];
}

function lerp(a: LngLat, b: LngLat, t: number): LngLat {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
}

const clamp01 = (value: number): number => Math.min(1, Math.max(0, value));

/** The points of one rounded corner: a quadratic curve from `start` through the control point `corner` to `end`. */
function cornerCurve(start: Xy, corner: Xy, end: Xy): Xy[] {
  const out: Xy[] = [];
  for (let k = 0; k <= FILLET_STEPS; k++) {
    const t = k / FILLET_STEPS;
    const u = 1 - t;
    out.push([u * u * start[0] + 2 * u * t * corner[0] + t * t * end[0], u * u * start[1] + 2 * u * t * corner[1] + t * t * end[1]]);
  }
  return out;
}

function towards(from: Xy, to: Xy, length: number, distance: number): Xy {
  const f = distance / length;
  return [from[0] + (to[0] - from[0]) * f, from[1] + (to[1] - from[1]) * f];
}

/**
 * Round the corners of a polyline. Every interior vertex is replaced by a short curve that starts and ends at most
 * `radiusM` from it, and never more than half of either neighbouring segment, so endpoints are kept and corners never overlap.
 */
export function filletPolyline(coords: readonly LngLat[], radiusM: number): LngLat[] {
  const first = coords[0];
  if (first === undefined || coords.length < 3 || !(radiusM > 0)) return coords.map((c) => [c[0], c[1]]);
  const pts = coords.map((c) => toLocal(first, c));
  const out: Xy[] = [pts[0] as Xy];
  for (let i = 1; i < pts.length - 1; i++) {
    const prev = pts[i - 1] as Xy;
    const corner = pts[i] as Xy;
    const next = pts[i + 1] as Xy;
    const lenIn = Math.hypot(corner[0] - prev[0], corner[1] - prev[1]);
    const lenOut = Math.hypot(next[0] - corner[0], next[1] - corner[1]);
    const cut = Math.min(radiusM, lenIn / 2, lenOut / 2);
    if (cut < 1e-6) {
      out.push(corner);
      continue;
    }
    out.push(...cornerCurve(towards(corner, prev, lenIn, cut), corner, towards(corner, next, lenOut, cut)));
  }
  out.push(pts[pts.length - 1] as Xy);
  return out.map((p) => fromLocal(first, p));
}

/** The part of a line between `fromM` and `toM` metres from its start. Empty when the range holds no length. */
export function sliceAlong(coords: readonly LngLat[], fromM: number, toM: number): LngLat[] {
  const out: LngLat[] = [];
  if (!(toM > fromM)) return out;
  let at = 0;
  for (let i = 1; i < coords.length; i++) {
    const a = coords[i - 1] as LngLat;
    const b = coords[i] as LngLat;
    const len = distanceM(a, b);
    if (at + len > fromM && at < toM) {
      if (out.length === 0) out.push(len > 0 ? lerp(a, b, clamp01((fromM - at) / len)) : a);
      out.push(len > 0 ? lerp(a, b, clamp01((toM - at) / len)) : b);
    }
    at += len;
  }
  return out;
}

/** One drawn line: a segment of a leg on one level, with its corners rounded and its length measured. */
export interface PlanSegment {
  /** Position among all segments of the route, in travel order. */
  readonly index: number;
  readonly legIndex: number;
  readonly levelId: LevelId;
  readonly coordinates: readonly LngLat[];
  readonly lengthM: number;
  /** Metres from the start of the route to the start of this segment. */
  readonly startM: number;
}

/** A route as it is drawn. Progress is measured on the drawn lines so the boundary is exact. */
export interface RoutePlan {
  readonly segments: readonly PlanSegment[];
  readonly totalM: number;
  /** Per leg: where it starts and how long it is, in drawn metres. */
  readonly legs: ReadonlyArray<{ readonly startM: number; readonly lengthM: number; readonly routeLengthM: number }>;
}

export function buildRoutePlan(routes: Route | readonly Route[], radiusM: number): RoutePlan {
  const list: readonly Route[] = Array.isArray(routes) ? routes : [routes as Route];
  const segments: PlanSegment[] = [];
  const legs: Array<{ startM: number; lengthM: number; routeLengthM: number }> = [];
  let at = 0;
  for (const leg of list.flatMap((route) => route.legs)) {
    const legStart = at;
    for (const segment of leg.segments) {
      const coordinates = filletPolyline(segment.coordinates, radiusM);
      const lengthM = lineLengthM(coordinates);
      segments.push({ index: segments.length, legIndex: legs.length, levelId: segment.levelId, coordinates, lengthM, startM: at });
      at += lengthM;
    }
    legs.push({ startM: legStart, lengthM: at - legStart, routeLengthM: leg.distanceM });
  }
  return { segments, totalM: at, legs };
}

export interface ProgressPosition {
  /** Metres from the start of the route. */
  readonly offsetM: number;
  readonly legIndex: number;
  /** Progress through that leg, 0..1. */
  readonly legFraction: number;
  /** The segment that holds the boundary. */
  readonly segmentIndex: number;
  /** Progress through that segment, 0..1: the value `line-progress` is compared with. */
  readonly segmentFraction: number;
}

/** Map a fraction of the whole route to the leg and segment holding it, each with its own local fraction. */
export function progressToLeg(plan: RoutePlan, fraction: number): ProgressPosition {
  const offsetM = clamp01(Number.isNaN(fraction) ? 0 : fraction) * plan.totalM;
  const drawn = plan.segments.filter((s) => s.lengthM > 0);
  const found = drawn.find((s) => offsetM < s.startM + s.lengthM) ?? drawn[drawn.length - 1];
  if (!found) return { offsetM: 0, legIndex: 0, legFraction: 0, segmentIndex: 0, segmentFraction: 0 };
  const leg = plan.legs[found.legIndex];
  const legFraction = leg && leg.lengthM > 0 ? clamp01((offsetM - leg.startM) / leg.lengthM) : 0;
  return { offsetM, legIndex: found.legIndex, legFraction, segmentIndex: found.index, segmentFraction: clamp01((offsetM - found.startM) / found.lengthM) };
}

/** The route fraction of a point `offsetM` metres along leg `legIndex`, by the route's own leg length. */
export function legOffsetToFraction(plan: RoutePlan, legIndex: number, offsetM: number): number {
  const leg = plan.legs[legIndex];
  if (!leg || plan.totalM <= 0) return 0;
  const along = leg.routeLengthM > 0 ? clamp01(offsetM / leg.routeLengthM) : 0;
  return clamp01((leg.startM + along * leg.lengthM) / plan.totalM);
}
