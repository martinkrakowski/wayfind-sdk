import { boundsOf, distanceM, distanceToPolygonM, pointInPolygon } from '@wayfind-sdk/core';
import type { LngLat } from '@wayfind-sdk/core';
import type { MultiPolygon, Polygon } from 'geojson';

const GRID = 9;
const REFINEMENTS = 5;
/** Degrees: more than any venue is wide, so the frame around the footprint is always outside it. */
const FRAME = 1;

/** The best interior point of a footprint and how much room there is around it, in metres. */
export interface Pole {
  readonly point: LngLat;
  /** Radius of the largest circle around `point` that stays inside the footprint. */
  readonly radiusM: number;
  /** Bounding box of the footprint, in metres. */
  readonly widthM: number;
  readonly heightM: number;
}

/**
 * The point of a footprint farthest from every edge (its pole of inaccessibility), found by a coarse grid
 * that is refined around the best cell. Concave and L-shaped units get a label on their widest part, where a
 * centroid can fall outside the polygon. A multipolygon is labelled on its first part.
 *
 * The room around a point inside the footprint is its distance to the footprint's complement (a frame with the
 * footprint cut out, plus each hole as an island), which the core's `distanceToPolygonM` already measures.
 */
export function poleOfInaccessibility(geometry: Polygon | MultiPolygon): Pole {
  const polygon = geometry.type === 'Polygon' ? geometry.coordinates : (geometry.coordinates[0] ?? []);
  const [outer = [], ...holes] = polygon;
  const [west, south, east, north] = boundsOf(outer as unknown as LngLat[]);
  const frame = [[west - FRAME, south - FRAME], [east + FRAME, south - FRAME], [east + FRAME, north + FRAME], [west - FRAME, north + FRAME], [west - FRAME, south - FRAME]];
  const footprint: Polygon = { type: 'Polygon', coordinates: polygon };
  const complement: MultiPolygon = { type: 'MultiPolygon', coordinates: [[frame, outer], ...holes.map((hole) => [hole])] };
  const room = (p: LngLat): number => (pointInPolygon(p, footprint) ? distanceToPolygonM(p, complement) : -1);

  let best = { at: [(west + east) / 2, (south + north) / 2] as LngLat, d: -1 };
  let half = Math.max(east - west, north - south) / 2;
  for (let step = 0; step <= REFINEMENTS; step++) {
    const [cx, cy] = best.at;
    best = { at: [cx, cy], d: -1 };
    for (let i = 0; i < GRID * GRID; i++) {
      const at: LngLat = [cx + (2 * half * (i % GRID)) / (GRID - 1) - half, cy + (2 * half * Math.floor(i / GRID)) / (GRID - 1) - half];
      const d = room(at);
      if (d > best.d) best = { at, d };
    }
    half = (2 * half) / (GRID - 1);
  }
  return { point: best.at, radiusM: Math.max(best.d, 0), widthM: distanceM([west, south], [east, south]), heightM: distanceM([west, south], [west, north]) };
}
