import type { Polygon } from 'geojson';
import { describe, expect, it } from 'vitest';
import { insetPolygon } from '../../src/render-geometry/inset.js';

const M = 1 / 111_320; // degrees of latitude per metre
/** Axis-aligned rectangle in metres on the equator, where a degree of longitude equals one of latitude. */
const rect = (x: number, y: number, w: number, h: number): Polygon['coordinates'][number] =>
  [[x, y], [x + w, y], [x + w, y + h], [x, y + h], [x, y]].map(([px, py]) => [(px ?? 0) * M, (py ?? 0) * M]);
const poly = (...rings: Polygon['coordinates']): Polygon => ({ type: 'Polygon', coordinates: rings });
const metres = (p: Polygon): number[][] => (p.coordinates[0] ?? []).map(([x, y]) => [Math.round((x ?? 0) / M * 1000) / 1000, Math.round((y ?? 0) / M * 1000) / 1000]);

describe('insetPolygon', () => {
  it('shrinks a rectangle evenly', () => {
    const out = insetPolygon(poly(rect(0, 0, 10, 6)), 0.2);
    expect(out).not.toBeNull();
    expect(metres(out as Polygon)).toEqual([[0.2, 0.2], [9.8, 0.2], [9.8, 5.8], [0.2, 5.8], [0.2, 0.2]]);
  });

  it('accepts either winding order', () => {
    const reversed = rect(0, 0, 10, 6).reverse();
    expect(insetPolygon(poly(reversed), 0.2)).not.toBeNull();
  });

  it('insets an L-shape with a mitred inner corner', () => {
    const l: Polygon['coordinates'][number] = [[0, 0], [10, 0], [10, 4], [4, 4], [4, 10], [0, 10], [0, 0]].map(([x, y]) => [(x ?? 0) * M, (y ?? 0) * M]);
    const out = insetPolygon(poly(l), 0.5);
    expect(out).not.toBeNull();
    const pts = metres(out as Polygon);
    expect(pts).toContainEqual([3.5, 3.5]);
    expect(pts).toContainEqual([0.5, 0.5]);
    expect(pts).toContainEqual([9.5, 3.5]);
  });

  it('grows a hole while shrinking the outer ring', () => {
    const out = insetPolygon(poly(rect(0, 0, 20, 20), rect(8, 8, 4, 4).reverse()), 0.5) as Polygon;
    expect(out).not.toBeNull();
    const hole = (out.coordinates[1] ?? []).map(([x, y]) => [Math.round((x ?? 0) / M * 10) / 10, Math.round((y ?? 0) / M * 10) / 10]);
    const xs = hole.map((p) => p[0] ?? 0);
    expect(Math.min(...xs)).toBeCloseTo(7.5, 1);
    expect(Math.max(...xs)).toBeCloseTo(12.5, 1);
  });

  it('returns null for slivers that would collapse', () => {
    expect(insetPolygon(poly(rect(0, 0, 10, 0.3)), 0.2)).toBeNull();
    expect(insetPolygon(poly(rect(0, 0, 0.3, 0.3)), 0.2)).toBeNull();
  });

  it('returns null when a hole would touch the outer ring', () => {
    expect(insetPolygon(poly(rect(0, 0, 10, 10), rect(0.3, 4, 2, 2).reverse()), 0.2)).toBeNull();
  });

  it('returns null for a needle spike beyond the mitre limit, a zero offset and degenerate rings', () => {
    const needle: Polygon['coordinates'][number] = [[0, 0], [20, 0.2], [0, 0.4], [0, 0]].map(([x, y]) => [(x ?? 0) * M, (y ?? 0) * M]);
    expect(insetPolygon(poly(needle), 0.05)).toBeNull();
    expect(insetPolygon(poly(rect(0, 0, 10, 10)), 0)).toBeNull();
    expect(insetPolygon(poly([[0, 0], [M, 0], [0, 0]]), 0.1)).toBeNull();
  });
});
