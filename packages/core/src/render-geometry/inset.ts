import type { MultiPolygon, Polygon, Position } from 'geojson';

type Pt = readonly [x: number, y: number];

const METRES_PER_DEGREE = 111_320;
/** A mitre longer than this many offsets is a spike; the polygon is rejected instead. */
const MITRE_LIMIT = 2.5;
const MIN_AREA_M2 = 0.01;
const EPS = 1e-9;

function signedArea(ring: readonly Pt[]): number {
  let sum = 0;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % ring.length];
    if (a && b) sum += a[0] * b[1] - b[0] * a[1];
  }
  return sum / 2;
}

/** Drop the closing vertex and consecutive duplicates. */
function open(ring: readonly Position[], toLocal: (p: Position) => Pt): Pt[] {
  const pts: Pt[] = [];
  for (const position of ring) {
    const p = toLocal(position);
    const last = pts.at(-1);
    if (!last || Math.hypot(p[0] - last[0], p[1] - last[1]) > EPS) pts.push(p);
  }
  const first = pts[0];
  const last = pts.at(-1);
  if (first && last && pts.length > 1 && Math.hypot(first[0] - last[0], first[1] - last[1]) <= EPS) pts.pop();
  return pts;
}

/** Move every edge `d` to its left and re-join with mitres. Null when a mitre exceeds the limit. */
function offsetRing(ring: readonly Pt[], d: number): Pt[] | null {
  const n = ring.length;
  const out: Pt[] = [];
  for (let i = 0; i < n; i++) {
    const prev = ring[(i + n - 1) % n];
    const cur = ring[i];
    const next = ring[(i + 1) % n];
    if (!prev || !cur || !next) return null;
    const l0 = Math.hypot(cur[0] - prev[0], cur[1] - prev[1]);
    const l1 = Math.hypot(next[0] - cur[0], next[1] - cur[1]);
    const n0: Pt = [-(cur[1] - prev[1]) / l0, (cur[0] - prev[0]) / l0];
    const n1: Pt = [-(next[1] - cur[1]) / l1, (next[0] - cur[0]) / l1];
    const denominator = 1 + n0[0] * n1[0] + n0[1] * n1[1];
    if (denominator < 2 / (MITRE_LIMIT * MITRE_LIMIT)) return null;
    out.push([cur[0] + ((n0[0] + n1[0]) / denominator) * d, cur[1] + ((n0[1] + n1[1]) / denominator) * d]);
  }
  return out;
}

/** True when every offset edge still points the way the original edge did. A flipped edge means the ring collapsed. */
function keepsDirection(before: readonly Pt[], after: readonly Pt[]): boolean {
  for (let i = 0; i < before.length; i++) {
    const a0 = before[i];
    const a1 = before[(i + 1) % before.length];
    const b0 = after[i];
    const b1 = after[(i + 1) % after.length];
    if (!a0 || !a1 || !b0 || !b1) return false;
    const dot = (a1[0] - a0[0]) * (b1[0] - b0[0]) + (a1[1] - a0[1]) * (b1[1] - b0[1]);
    if (dot <= 0) return false;
  }
  return true;
}

function cross(o: Pt, a: Pt, b: Pt): number {
  return (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
}

function onSegment(a: Pt, b: Pt, p: Pt): boolean {
  return Math.min(a[0], b[0]) - EPS <= p[0] && p[0] <= Math.max(a[0], b[0]) + EPS && Math.min(a[1], b[1]) - EPS <= p[1] && p[1] <= Math.max(a[1], b[1]) + EPS;
}

function segmentsCross(a: Pt, b: Pt, c: Pt, d: Pt): boolean {
  const d1 = cross(a, b, c);
  const d2 = cross(a, b, d);
  const d3 = cross(c, d, a);
  const d4 = cross(c, d, b);
  if (((d1 > EPS && d2 < -EPS) || (d1 < -EPS && d2 > EPS)) && ((d3 > EPS && d4 < -EPS) || (d3 < -EPS && d4 > EPS))) return true;
  return (
    (Math.abs(d1) <= EPS && onSegment(a, b, c)) ||
    (Math.abs(d2) <= EPS && onSegment(a, b, d)) ||
    (Math.abs(d3) <= EPS && onSegment(c, d, a)) ||
    (Math.abs(d4) <= EPS && onSegment(c, d, b))
  );
}

interface Edge { readonly ring: number; readonly index: number; readonly a: Pt; readonly b: Pt }

function edgesOf(rings: readonly (readonly Pt[])[]): Edge[] {
  const edges: Edge[] = [];
  rings.forEach((ring, r) => {
    ring.forEach((a, i) => {
      const b = ring[(i + 1) % ring.length];
      if (b) edges.push({ ring: r, index: i, a, b });
    });
  });
  return edges;
}

function adjacent(e: Edge, f: Edge, ringLength: number): boolean {
  if (e.ring !== f.ring) return false;
  const gap = Math.abs(e.index - f.index);
  return gap === 1 || gap === ringLength - 1;
}

/** Any two edges that cross or touch, other than neighbours in one ring. */
function selfIntersects(rings: readonly (readonly Pt[])[]): boolean {
  const edges = edgesOf(rings);
  for (let i = 0; i < edges.length; i++) {
    for (let j = i + 1; j < edges.length; j++) {
      const e = edges[i];
      const f = edges[j];
      if (!e || !f) continue;
      if (adjacent(e, f, rings[e.ring]?.length ?? 0)) continue;
      if (segmentsCross(e.a, e.b, f.a, f.b)) return true;
    }
  }
  return false;
}

/**
 * Shrink a polygon by `metres` with mitred corners; holes grow by the same amount.
 * Coordinates are `[lng, lat]`. Returns null when the result would self-intersect, collapse or
 * spike, so the caller can fall back to the original footprint.
 */
export function insetPolygon(polygon: Polygon, metres: number): Polygon | null {
  const outer = polygon.coordinates[0];
  if (!outer || metres <= 0) return null;
  const lat0 = outer[0]?.[1] ?? 0;
  const lng0 = outer[0]?.[0] ?? 0;
  const kx = METRES_PER_DEGREE * Math.cos((lat0 * Math.PI) / 180);
  const toLocal = (p: Position): Pt => [((p[0] ?? 0) - lng0) * kx, ((p[1] ?? 0) - lat0) * METRES_PER_DEGREE];
  const toGeo = (p: Pt): Position => [lng0 + p[0] / kx, lat0 + p[1] / METRES_PER_DEGREE];

  const after: Pt[][] = [];
  for (const [index, source] of polygon.coordinates.entries()) {
    let ring = open(source, toLocal);
    if (ring.length < 3) return null;
    const wantCcw = index === 0;
    if (signedArea(ring) > 0 !== wantCcw) ring = ring.reverse();
    const moved = offsetRing(ring, metres);
    if (!moved || !keepsDirection(ring, moved)) return null;
    const area = signedArea(moved);
    if ((index === 0 && area < MIN_AREA_M2) || (index > 0 && area > -MIN_AREA_M2)) return null;
    after.push(moved);
  }
  if (selfIntersects(after)) return null;
  return {
    type: 'Polygon',
    coordinates: after.map((ring) => {
      const geo = ring.map(toGeo);
      const first = geo[0];
      return first ? [...geo, first] : geo;
    }),
  };
}

type AreaGeometry = Polygon | MultiPolygon;

/** `insetPolygon` for a polygon or a multipolygon; a part that cannot be inset keeps its original footprint. */
export function insetGeometry<G extends AreaGeometry>(geometry: G, metres: number): AreaGeometry {
  if (geometry.type === 'Polygon') return insetPolygon(geometry, metres) ?? geometry;
  return {
    type: 'MultiPolygon',
    coordinates: geometry.coordinates.map((coordinates) => (insetPolygon({ type: 'Polygon', coordinates }, metres) ?? { coordinates }).coordinates),
  };
}
