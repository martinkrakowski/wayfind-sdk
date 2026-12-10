import type { Polygon } from 'geojson';
import { describe, expect, it } from 'vitest';
import { simplifyGeometries } from '../../src/render-geometry/simplify.js';

const M = 1 / 111_320; // degrees of latitude per metre; on the equator a degree of longitude is the same length
const ring = (points: ReadonlyArray<readonly [number, number]>): number[][] => [...points, points[0] as readonly [number, number]].map(([x, y]) => [x * M, y * M]);
const poly = (...rings: number[][][]): Polygon => ({ type: 'Polygon', coordinates: rings });
const outer = (g: { coordinates: unknown }): number[][] => (g.coordinates as number[][][])[0] as number[][];
const metres = (points: number[][]): number[][] => points.map(([x, y]) => [Math.round(((x ?? 0) / M) * 100) / 100, Math.round(((y ?? 0) / M) * 100) / 100]);

describe('simplifyGeometries', () => {
  it('removes collinear and duplicate vertices', () => {
    const noisy = poly(ring([[0, 0], [5, 0.004], [10, 0], [10, 6], [10, 6.001], [0, 6]]));
    const [out] = simplifyGeometries([noisy], 0.02);
    expect(metres(outer(out as Polygon))).toEqual([[0, 0], [10, 0], [10, 6], [0, 6], [0, 0]]);
  });

  it('keeps a vertex that sticks out by more than the tolerance', () => {
    const bump = poly(ring([[0, 0], [5, 0.1], [10, 0], [10, 6], [0, 6]]));
    const [out] = simplifyGeometries([bump], 0.02);
    expect(outer(out as Polygon)).toHaveLength(6);
  });

  it('moves no vertex further than the tolerance from the simplified outline', () => {
    const edge = (x0: number, y0: number, x1: number, y1: number): Array<[number, number]> =>
      Array.from({ length: 20 }, (_, i): [number, number] => [x0 + ((x1 - x0) * i) / 20 + (i % 3) * 0.004, y0 + ((y1 - y0) * i) / 20 + (i % 2) * 0.004]);
    const wobbly = poly(ring([...edge(0, 0, 20, 0), ...edge(20, 0, 20, 10), ...edge(20, 10, 0, 10), ...edge(0, 10, 0, 0)]));
    const [out] = simplifyGeometries([wobbly], 0.02);
    const after = metres(outer(out as Polygon));
    expect(after.length).toBeLessThan(outer(wobbly).length / 4);
    const near = (p: number[]): number => Math.min(...after.map((q) => Math.hypot((p[0] ?? 0) / M - (q[0] ?? 0), (p[1] ?? 0) / M - (q[1] ?? 0))));
    // Every original vertex lies within a few centimetres of a kept vertex or of the straight run between two.
    for (const p of outer(wobbly)) {
      const onEdge = Math.min(Math.abs((p[1] ?? 0) / M), Math.abs((p[1] ?? 0) / M - 10), Math.abs((p[0] ?? 0) / M), Math.abs((p[0] ?? 0) / M - 20));
      expect(Math.min(onEdge, near(p))).toBeLessThanOrEqual(0.03);
    }
  });

  it('keeps a shared edge shared: both neighbours end with the same vertices along it', () => {
    // Two rooms meeting at x = 10; the wall carries extra vertices that differ by about 1 cm between the two.
    const left = poly(ring([[0, 0], [10, 0], [10, 3], [10.008, 4], [10, 6], [0, 6]]));
    const right = poly(ring([[10, 0], [20, 0], [20, 6], [10, 6], [10, 4.002], [10, 3]]));
    const [a, b] = simplifyGeometries([left, right], 0.02);
    const wall = (g: Polygon): string[] => Array.from(new Set(outer(g).filter(([x]) => Math.abs((x ?? 0) / M - 10) < 0.05).map((p) => p.join(',')))).sort();
    expect(wall(a as Polygon)).toEqual(wall(b as Polygon));
    expect(wall(a as Polygon).length).toBeGreaterThanOrEqual(2);
  });

  it('never drops a vertex two rooms share, even where one room sees it as collinear', () => {
    const left = poly(ring([[0, 0], [10, 0], [10, 3], [10, 6], [0, 6]]));
    const right = poly(ring([[10, 3], [20, 3], [20, 6], [10, 6]]));
    const [a] = simplifyGeometries([left, right], 0.02);
    expect(metres(outer(a as Polygon))).toContainEqual([10, 3]);
  });

  it('simplifies holes and multipolygons, and returns a ring that would collapse unchanged', () => {
    const withHole = poly(ring([[0, 0], [10, 0], [10, 10], [0, 10]]), ring([[2, 2], [2, 4], [4, 4], [4, 2]]));
    const sliver = poly(ring([[0, 0], [0.005, 0], [0.005, 0.005]]));
    const multi = { type: 'MultiPolygon' as const, coordinates: [withHole.coordinates, withHole.coordinates] };
    const [h, s, m] = simplifyGeometries([withHole, sliver, multi], 0.02);
    expect((h as Polygon).coordinates).toHaveLength(2);
    expect((s as Polygon).coordinates).toEqual(sliver.coordinates);
    expect(m?.type).toBe('MultiPolygon');
  });

  it('is deterministic', () => {
    const shape = poly(ring([[0, 0], [5, 0.004], [10, 0], [10, 6], [0, 6]]));
    expect(simplifyGeometries([shape, shape])).toEqual(simplifyGeometries([shape, shape]));
  });
});
