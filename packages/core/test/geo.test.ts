import type { MultiPolygon, Polygon } from 'geojson';
import { describe, expect, it } from 'vitest';
import {
  bearingDeg,
  boundsOf,
  centroid,
  distanceM,
  distanceToPolygonM,
  lineLengthM,
  pointAlongLine,
  pointInPolygon,
  turnAngleDeg,
  type LngLat,
} from '@wayfind-sdk/core';

const M_PER_DEG_LAT = 111194.9266;

const square = (x0: number, y0: number, x1: number, y1: number): number[][] => [
  [x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, y0],
];

describe('geo', () => {
  it('geo: distanceM matches a known 100 m offset within 0.1 m', () => {
    const a: LngLat = [-30, 45];
    const north: LngLat = [-30, 45 + 100 / M_PER_DEG_LAT];
    expect(Math.abs(distanceM(a, north) - 100)).toBeLessThan(0.1);
    expect(distanceM(a, a)).toBe(0);
    const east: LngLat = [-30 + 100 / (M_PER_DEG_LAT * Math.cos((45 * Math.PI) / 180)), 45];
    expect(Math.abs(distanceM(a, east) - 100)).toBeLessThan(0.1);
  });

  it('geo: bearingDeg is 0 north, 90 east, 180 south, 270 west', () => {
    const o: LngLat = [10, 10];
    expect(bearingDeg(o, [10, 10.001])).toBeCloseTo(0, 6);
    expect(bearingDeg(o, [10.001, 10])).toBeCloseTo(90, 1);
    expect(bearingDeg(o, [10, 9.999])).toBeCloseTo(180, 6);
    expect(bearingDeg(o, [9.999, 10])).toBeCloseTo(270, 1);
  });

  it('geo: turnAngleDeg wraps across north (350 to 10 is +20)', () => {
    expect(turnAngleDeg(350, 10)).toBeCloseTo(20, 9);
    expect(turnAngleDeg(10, 350)).toBeCloseTo(-20, 9);
    expect(turnAngleDeg(0, 180)).toBe(180);
    expect(turnAngleDeg(90, 0)).toBe(-90);
  });

  it('geo: pointAlongLine clamps and interpolates', () => {
    const line: LngLat[] = [[0, 0], [0, 0.001], [0.001, 0.001]];
    const total = lineLengthM(line);
    const first = distanceM(line[0] as LngLat, line[1] as LngLat);
    expect(pointAlongLine(line, -5)).toEqual({ position: [0, 0], segmentIndex: 0 });
    const mid = pointAlongLine(line, first / 2);
    expect(mid.segmentIndex).toBe(0);
    expect(mid.position[1]).toBeCloseTo(0.0005, 9);
    const second = pointAlongLine(line, first + 1);
    expect(second.segmentIndex).toBe(1);
    expect(second.position[1]).toBeCloseTo(0.001, 9);
    expect(pointAlongLine(line, total + 50)).toEqual({ position: [0.001, 0.001], segmentIndex: 1 });
    expect(pointAlongLine([[3, 4]], 10)).toEqual({ position: [3, 4], segmentIndex: 0 });
    expect(() => pointAlongLine([], 1)).toThrow(RangeError);
  });

  it('geo: distanceToPolygonM is 0 inside and the edge distance outside', () => {
    const poly: Polygon = { type: 'Polygon', coordinates: [square(0, 0, 0.001, 0.001)] };
    expect(distanceToPolygonM([0.0005, 0.0005], poly)).toBe(0);
    const outside = distanceToPolygonM([0.0005, 0.001 + 50 / M_PER_DEG_LAT], poly);
    expect(Math.abs(outside - 50)).toBeLessThan(0.1);
    const multi: MultiPolygon = { type: 'MultiPolygon', coordinates: [poly.coordinates, [square(0.01, 0, 0.011, 0.001)]] };
    const nearSecond = distanceToPolygonM([0.0099, 0.0005], multi);
    expect(nearSecond).toBeGreaterThan(0);
    expect(nearSecond).toBeLessThan(distanceToPolygonM([0.0099, 0.0005], poly));
  });

  it('geo: pointInPolygon respects holes', () => {
    const poly: Polygon = {
      type: 'Polygon',
      coordinates: [square(0, 0, 0.003, 0.003), square(0.001, 0.001, 0.002, 0.002)],
    };
    expect(pointInPolygon([0.0005, 0.0005], poly)).toBe(true);
    expect(pointInPolygon([0.0015, 0.0015], poly)).toBe(false);
    expect(pointInPolygon([0.01, 0.01], poly)).toBe(false);
    // A point in the hole is outside, at the hole's edge distance.
    expect(distanceToPolygonM([0.0015, 0.0015], poly)).toBeGreaterThan(30);
  });

  it('geo: centroid is area-weighted over outer rings', () => {
    const rect: Polygon = { type: 'Polygon', coordinates: [square(0, 0, 0.002, 0.001)] };
    const c = centroid(rect);
    expect(c[0]).toBeCloseTo(0.001, 8);
    expect(c[1]).toBeCloseTo(0.0005, 8);
    const multi: MultiPolygon = {
      type: 'MultiPolygon',
      coordinates: [[square(0, 0, 0.001, 0.001)], [square(0.002, 0, 0.004, 0.001)]],
    };
    // Areas 1 and 2 (x-widths) put the weighted centre at (1*0.0005 + 2*0.003) / 3.
    expect(centroid(multi)[0]).toBeCloseTo((0.0005 + 2 * 0.003) / 3, 7);
    const clockwise: Polygon = { type: 'Polygon', coordinates: [square(0, 0, 0.002, 0.001).reverse()] };
    expect(centroid(clockwise)[0]).toBeCloseTo(0.001, 8);
    const flat: Polygon = { type: 'Polygon', coordinates: [[[0, 0], [1, 0], [2, 0], [0, 0]]] };
    expect(centroid(flat)[0]).toBeCloseTo(0.75, 9);
  });

  it('geo: boundsOf returns west, south, east, north', () => {
    expect(boundsOf([[1, 5], [-2, 7], [3, -1]])).toEqual([-2, -1, 3, 7]);
  });
});
