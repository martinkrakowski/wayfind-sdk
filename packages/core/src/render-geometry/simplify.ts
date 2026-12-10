import type { MultiPolygon, Polygon, Position } from 'geojson';

type AreaGeometry = Polygon | MultiPolygon;
type Ring = readonly Position[];
type Pt = readonly [x: number, y: number];

const METRES_PER_DEGREE = 111_320;
/** Default simplification tolerance: 2 cm, the quality bar's B4. */
export const DEFAULT_TOLERANCE_M = 0.02;

/** Metres per degree of longitude and latitude at one reference latitude. */
interface Scale { readonly kx: number; readonly ky: number }

const keyOf = (p: Position, scale: Scale, tolerance: number): string => `${Math.round(((p[0] ?? 0) * scale.kx) / tolerance)},${Math.round(((p[1] ?? 0) * scale.ky) / tolerance)}`;

function snapPoint(p: Position, scale: Scale, tolerance: number): Position {
  return [(Math.round(((p[0] ?? 0) * scale.kx) / tolerance) * tolerance) / scale.kx, (Math.round(((p[1] ?? 0) * scale.ky) / tolerance) * tolerance) / scale.ky];
}

/** The values in ascending order, as a new array (the package targets ES2022, which has no `toSorted`). */
const ascending = (values: Iterable<number>): number[] => Array.from(values).sort((a, b) => a - b);

/** Distance in metres from `p` to the segment `a`-`b`. */
function distanceToSegment(p: Pt, a: Pt, b: Pt): number {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const lengthSq = dx * dx + dy * dy;
  const t = lengthSq === 0 ? 0 : Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / lengthSq));
  return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy));
}

/** Indices of `chain` (inclusive ends) that a Douglas-Peucker pass keeps. */
function keepChain(chain: readonly Pt[], tolerance: number): number[] {
  const keep = new Set<number>([0, chain.length - 1]);
  const stack: Array<[number, number]> = [[0, chain.length - 1]];
  for (let range = stack.pop(); range; range = stack.pop()) {
    const [from, to] = range;
    let worst = -1;
    let worstDistance = tolerance;
    for (let i = from + 1; i < to; i++) {
      const d = distanceToSegment(chain[i] as Pt, chain[from] as Pt, chain[to] as Pt);
      if (d > worstDistance) {
        worst = i;
        worstDistance = d;
      }
    }
    if (worst === -1) continue;
    keep.add(worst);
    stack.push([from, worst], [worst, to]);
  }
  return ascending(keep);
}

/** Vertices that must survive: any vertex that more than one ring uses, so shared edges stay shared. */
function sharedKeys(rings: readonly Ring[], scale: Scale, tolerance: number): Set<string> {
  const owners = new Map<string, number>();
  rings.forEach((ring, index) => {
    for (const key of new Set(ring.map((p) => keyOf(p, scale, tolerance)))) {
      const first = owners.get(key);
      if (first === undefined) owners.set(key, index);
      else if (first !== index) owners.set(key, -1);
    }
  });
  return new Set([...owners].filter(([, owner]) => owner === -1).map(([key]) => key));
}

/** Snap a ring to the grid and drop consecutive duplicates and the closing point. */
function snapRing(ring: Ring, scale: Scale, tolerance: number): Position[] {
  const out: Position[] = [];
  let previous = '';
  for (const p of ring) {
    const key = keyOf(p, scale, tolerance);
    if (key === previous) continue;
    previous = key;
    out.push(snapPoint(p, scale, tolerance));
  }
  const first = out[0];
  const last = out.at(-1);
  if (out.length > 1 && first && last && keyOf(first, scale, tolerance) === keyOf(last, scale, tolerance)) out.pop();
  return out;
}

function anchorsOf(open: readonly Position[], local: readonly Pt[], shared: ReadonlySet<string>, scale: Scale, tolerance: number): number[] {
  const anchors = new Set<number>();
  open.forEach((p, i) => {
    if (shared.has(keyOf(p, scale, tolerance))) anchors.add(i);
  });
  anchors.add(0);
  let far = 0;
  let farDistance = -1;
  local.forEach((p, i) => {
    const d = Math.hypot(p[0] - (local[0]?.[0] ?? 0), p[1] - (local[0]?.[1] ?? 0));
    if (d > farDistance) {
      far = i;
      farDistance = d;
    }
  });
  anchors.add(far);
  return ascending(anchors);
}

function simplifyRing(ring: Ring, shared: ReadonlySet<string>, scale: Scale, tolerance: number): Position[] {
  const open = snapRing(ring, scale, tolerance);
  if (open.length < 4) return open.length < 3 ? [...ring] : closed(open);
  const local = open.map((p): Pt => [(p[0] ?? 0) * scale.kx, (p[1] ?? 0) * scale.ky]);
  const anchors = anchorsOf(open, local, shared, scale, tolerance);
  const kept = new Set<number>(anchors);
  anchors.forEach((from, n) => {
    const to = anchors[(n + 1) % anchors.length] as number;
    const indices: number[] = [];
    for (let i = from; i !== to; i = (i + 1) % open.length) indices.push(i);
    indices.push(to);
    const chain = indices.map((i) => local[i] as Pt);
    for (const k of keepChain(chain, tolerance)) kept.add(indices[k] as number);
  });
  const result = ascending(kept).map((i) => open[i] as Position);
  return result.length < 3 ? [...ring] : closed(result);
}

function closed(open: readonly Position[]): Position[] {
  const first = open[0];
  return first ? [...open, first] : [...open];
}

function ringsOf(geometry: AreaGeometry): Ring[] {
  return geometry.type === 'Polygon' ? geometry.coordinates : geometry.coordinates.flat();
}

function rebuild(geometry: AreaGeometry, next: () => Position[]): AreaGeometry {
  if (geometry.type === 'Polygon') return { type: 'Polygon', coordinates: geometry.coordinates.map(next) };
  return { type: 'MultiPolygon', coordinates: geometry.coordinates.map((polygon) => polygon.map(next)) };
}

function scaleFor(geometries: readonly AreaGeometry[]): Scale {
  const lat = ringsOf(geometries[0] ?? { type: 'Polygon', coordinates: [] })[0]?.[0]?.[1] ?? 0;
  return { kx: METRES_PER_DEGREE * Math.cos((lat * Math.PI) / 180), ky: METRES_PER_DEGREE };
}

/**
 * Simplify the polygons of one level together. Vertices are snapped to a grid of `toleranceM`, so vertices
 * that were meant to coincide do; collinear and near-collinear vertices are then removed within `toleranceM`
 * (Douglas-Peucker), except vertices shared by more than one ring, which always stay. Neighbouring polygons
 * therefore keep identical shared edges and never open a gap between them. A ring that would collapse is
 * returned unchanged. Output order and winding match the input.
 */
export function simplifyGeometries<G extends AreaGeometry>(geometries: readonly G[], toleranceM = DEFAULT_TOLERANCE_M): AreaGeometry[] {
  const scale = scaleFor(geometries);
  const tolerance = Math.max(toleranceM, 1e-6);
  const shared = sharedKeys(geometries.flatMap(ringsOf), scale, tolerance);
  return geometries.map((geometry) => {
    const rings = ringsOf(geometry).map((ring) => simplifyRing(ring, shared, scale, tolerance));
    let at = 0;
    return rebuild(geometry, () => rings[at++] as Position[]);
  });
}
