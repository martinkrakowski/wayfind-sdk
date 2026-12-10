import type { MultiPolygon, Polygon } from 'geojson';
import type { LngLat } from './types.js';

/** Mean Earth radius in metres (IUGG). */
export const EARTH_RADIUS_M = 6371008.8;

const DEG = Math.PI / 180;
const M_PER_DEG = EARTH_RADIUS_M * DEG;

type Point2 = readonly [x: number, y: number];

/** Great-circle distance in metres (haversine). */
export function distanceM(a: LngLat, b: LngLat): number {
  const dLat = (b[1] - a[1]) * DEG;
  const dLng = (b[0] - a[0]) * DEG;
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(a[1] * DEG) * Math.cos(b[1] * DEG) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Initial bearing from a to b, degrees clockwise from true north, in [0, 360). */
export function bearingDeg(a: LngLat, b: LngLat): number {
  const lat1 = a[1] * DEG;
  const lat2 = b[1] * DEG;
  const dLng = (b[0] - a[0]) * DEG;
  const y = Math.sin(dLng) * Math.cos(lat2);
  const x = Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLng);
  const deg = (Math.atan2(y, x) / DEG + 360) % 360;
  return deg >= 360 ? 0 : deg;
}

/** Signed change of heading in (-180, 180]; negative means a left turn. */
export function turnAngleDeg(inDeg: number, outDeg: number): number {
  const d = (((outDeg - inDeg) % 360) + 360) % 360;
  return d > 180 ? d - 360 : d;
}

/** Sum of great-circle segment lengths in metres. */
export function lineLengthM(coords: readonly LngLat[]): number {
  let total = 0;
  for (let i = 1; i < coords.length; i++) {
    total += distanceM(coords[i - 1] as LngLat, coords[i] as LngLat);
  }
  return total;
}

function lerp(a: LngLat, b: LngLat, t: number): LngLat {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
}

/** Point `offsetM` metres along a line, clamped to the line. `segmentIndex` is the segment holding it. */
export function pointAlongLine(
  coords: readonly LngLat[],
  offsetM: number,
): { position: LngLat; segmentIndex: number } {
  const first = coords[0];
  if (first === undefined) throw new RangeError('pointAlongLine needs at least one coordinate');
  const last = coords.length - 1;
  let remaining = Math.max(0, offsetM);
  for (let i = 0; i < last; i++) {
    const a = coords[i] as LngLat;
    const b = coords[i + 1] as LngLat;
    const len = distanceM(a, b);
    if (remaining <= len && len > 0) return { position: lerp(a, b, remaining / len), segmentIndex: i };
    remaining -= len;
  }
  return { position: (coords[last] ?? first) as LngLat, segmentIndex: Math.max(0, last - 1) };
}

function polygonsOf(geometry: Polygon | MultiPolygon): number[][][][] {
  return geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates;
}

function project(p: LngLat, origin: LngLat): Point2 {
  return [(p[0] - origin[0]) * Math.cos(origin[1] * DEG) * M_PER_DEG, (p[1] - origin[1]) * M_PER_DEG];
}

function unproject(p: Point2, origin: LngLat): LngLat {
  return [origin[0] + p[0] / (Math.cos(origin[1] * DEG) * M_PER_DEG), origin[1] + p[1] / M_PER_DEG];
}

function ringPoints(ring: readonly number[][], origin: LngLat): Point2[] {
  return ring.map((c) => project([c[0] as number, c[1] as number], origin));
}

interface RingMoment { area: number; cx: number; cy: number }

/** Signed area and area-weighted centroid sums of one ring (shoelace). */
function ringMoment(points: readonly Point2[]): RingMoment {
  const m = { area: 0, cx: 0, cy: 0 };
  for (let i = 0; i < points.length - 1; i++) {
    const [x0, y0] = points[i] as Point2;
    const [x1, y1] = points[i + 1] as Point2;
    const cross = x0 * y1 - x1 * y0;
    m.area += cross / 2;
    m.cx += ((x0 + x1) * cross) / 6;
    m.cy += ((y0 + y1) * cross) / 6;
  }
  return m;
}

function meanOf(coords: readonly number[][]): LngLat {
  let x = 0;
  let y = 0;
  for (const c of coords) {
    x += c[0] as number;
    y += c[1] as number;
  }
  const n = Math.max(1, coords.length);
  return [x / n, y / n];
}

/** Area-weighted centroid of the outer rings. Falls back to the vertex mean for a zero-area shape. */
export function centroid(geometry: Polygon | MultiPolygon): LngLat {
  const polygons = polygonsOf(geometry);
  const firstRing = polygons[0]?.[0] as number[][];
  const origin: LngLat = [(firstRing[0] as number[])[0] as number, (firstRing[0] as number[])[1] as number];
  let area = 0;
  let cx = 0;
  let cy = 0;
  for (const polygon of polygons) {
    const m = ringMoment(ringPoints(polygon[0] as number[][], origin));
    const sign = m.area < 0 ? -1 : 1;
    area += m.area * sign;
    cx += m.cx * sign;
    cy += m.cy * sign;
  }
  if (area === 0) return meanOf(polygons.flatMap((p) => p[0] as number[][]));
  return unproject([cx / area, cy / area], origin);
}

function inRing(p: LngLat, ring: readonly number[][]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i] as number[];
    const b = ring[j] as number[];
    const crosses = (a[1] as number) > p[1] !== (b[1] as number) > p[1];
    if (crosses && p[0] < (((b[0] as number) - (a[0] as number)) * (p[1] - (a[1] as number))) / ((b[1] as number) - (a[1] as number)) + (a[0] as number)) {
      inside = !inside;
    }
  }
  return inside;
}

function inPolygon(p: LngLat, polygon: readonly (readonly number[][])[]): boolean {
  const [outer, ...holes] = polygon;
  if (outer === undefined || !inRing(p, outer)) return false;
  return !holes.some((hole) => inRing(p, hole));
}

/** True when the point is inside the polygon and outside every hole. */
export function pointInPolygon(p: LngLat, geometry: Polygon | MultiPolygon): boolean {
  return polygonsOf(geometry).some((polygon) => inPolygon(p, polygon));
}

function distanceToSegment(a: Point2, b: Point2): number {
  // Distance from the origin (0, 0) to segment ab.
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const len2 = dx * dx + dy * dy;
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, -(a[0] * dx + a[1] * dy) / len2));
  return Math.hypot(a[0] + t * dx, a[1] + t * dy);
}

function distanceToRing(ring: readonly number[][], p: LngLat): number {
  const points = ringPoints(ring, p);
  let best = Infinity;
  for (let i = 0; i < points.length - 1; i++) {
    best = Math.min(best, distanceToSegment(points[i] as Point2, points[i + 1] as Point2));
  }
  return best;
}

/** Distance in metres from a point to the polygon's nearest edge, 0 when inside. */
export function distanceToPolygonM(p: LngLat, geometry: Polygon | MultiPolygon): number {
  if (pointInPolygon(p, geometry)) return 0;
  let best = Infinity;
  for (const polygon of polygonsOf(geometry)) {
    for (const ring of polygon) best = Math.min(best, distanceToRing(ring, p));
  }
  return best;
}

/** [west, south, east, north] of a set of coordinates. */
export function boundsOf(coords: readonly LngLat[]): [number, number, number, number] {
  let w = Infinity;
  let s = Infinity;
  let e = -Infinity;
  let n = -Infinity;
  for (const [lng, lat] of coords) {
    w = Math.min(w, lng);
    e = Math.max(e, lng);
    s = Math.min(s, lat);
    n = Math.max(n, lat);
  }
  return [w, s, e, n];
}
