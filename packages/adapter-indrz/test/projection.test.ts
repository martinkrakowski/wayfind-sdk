import { distanceM } from '@wayfind-sdk/core';
import { describe, expect, it } from 'vitest';
import { lngLatToMercator, looksProjected, mercatorToLngLat, toLngLat } from '../src/projection.js';

describe('projection', () => {
  it("mercator round-trips Harbour Mall's origin within 1 cm", () => {
    const origin = [-30, 45] as const;
    const [x, y] = lngLatToMercator(origin);
    const back = mercatorToLngLat(x, y);
    expect(distanceM(origin, back)).toBeLessThan(0.01);
  });

  it('known pair (0, 0) and (20037508.34, 0)', () => {
    const [lng0, lat0] = mercatorToLngLat(0, 0);
    expect(lng0).toBeCloseTo(0, 9);
    expect(lat0).toBeCloseTo(0, 9);
    const [lng, lat] = mercatorToLngLat(20037508.34, 0);
    expect(lng).toBeCloseTo(180, 6);
    expect(lat).toBeCloseTo(0, 9);
    expect(lngLatToMercator([180, 0])[0]).toBeCloseTo(20037508.34, 1);
  });

  it('tells metres from degrees and converts on request', () => {
    expect(looksProjected(-3339584.72, 5621521.49)).toBe(true);
    expect(looksProjected(-30, 45)).toBe(false);
    expect(toLngLat(-30, 45, 'EPSG:4326')).toEqual([-30, 45]);
    const [lng, lat] = toLngLat(...lngLatToMercator([-30, 45]), 'EPSG:3857');
    expect(lng).toBeCloseTo(-30, 8);
    expect(lat).toBeCloseTo(45, 8);
  });
});
