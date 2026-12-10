import { describe, expect, it } from 'vitest';
import { distanceM } from '@wayfind-sdk/core';
import type { LngLat } from '@wayfind-sdk/core';
import { routeToFeatureCollection, splitLineAt } from '../src/route-features.js';
import { segment, STEP, twoLevelRoute } from './route-fakes.js';

const line: LngLat[] = [[0, 0], [0, STEP], [0, 2 * STEP]];

describe('route features', () => {
  it('splitLineAt at 0, mid-segment, on a vertex and beyond the end', () => {
    expect(splitLineAt(line, 0)).toEqual({ before: [], after: line });
    const mid = splitLineAt(line, 5.56);
    expect(mid.before).toHaveLength(2);
    expect(mid.after).toHaveLength(3);
    expect(mid.before[1]).toEqual(mid.after[0]);
    expect(mid.before[1]?.[1]).toBeCloseTo(STEP / 2, 7);
    const vertexOffset = splitLineAt(line, distanceM(line[0] as LngLat, line[1] as LngLat));
    expect(vertexOffset.before).toEqual([line[0], line[1]]);
    expect(vertexOffset.after).toEqual([line[1], line[2]]);
    expect(splitLineAt(line, 1e6)).toEqual({ before: line, after: [] });
    expect(splitLineAt([], 5)).toEqual({ before: [], after: [] });
  });

  it('one line per segment with levelId and legIndex', () => {
    const fc = routeToFeatureCollection(twoLevelRoute(), null);
    const lines = fc.features.filter((f) => f.geometry.type === 'LineString');
    expect(lines.map((f) => f.properties)).toEqual([
      { levelId: 'L0', legIndex: 0, state: 'remaining' },
      { levelId: 'L1', legIndex: 0, state: 'remaining' },
    ]);
  });

  it('progress splits exactly one segment and marks earlier ones walked', () => {
    const route = twoLevelRoute();
    const fc = routeToFeatureCollection(route, 22.24 + 5);
    const states = fc.features
      .filter((f) => f.geometry.type === 'LineString')
      .map((f) => `${f.properties?.levelId}:${f.properties?.state}`);
    expect(states).toEqual(['L0:walked', 'L1:walked', 'L1:remaining']);
    const clampedHigh = routeToFeatureCollection(route, 1e9).features.filter((f) => f.properties?.state === 'remaining');
    expect(clampedHigh).toHaveLength(0);
    const clampedLow = routeToFeatureCollection(route, -5).features.filter((f) => f.properties?.state === 'walked');
    expect(clampedLow).toHaveLength(0);
  });

  it('transfer and destination points are present', () => {
    const fc = routeToFeatureCollection(twoLevelRoute(), null);
    const points = fc.features.filter((f) => f.geometry.type === 'Point');
    expect(points.map((f) => f.properties?.role)).toEqual(['transfer', 'destination']);
    expect(points[0]?.properties).toMatchObject({ levelId: 'L0', toLevelId: 'L1' });
    expect(points[1]?.geometry).toEqual({ type: 'Point', coordinates: [STEP, 2 * STEP] });
    expect(points[1]?.properties?.levelId).toBe('L1');
  });

  it('single-coordinate segment yields no line', () => {
    const route = twoLevelRoute();
    const single = {
      ...route,
      legs: [{ ...route.legs[0]!, segments: [segment('L0', [[0, 0]], 0)] }],
    };
    const fc = routeToFeatureCollection(single, null);
    expect(fc.features.filter((f) => f.geometry.type === 'LineString')).toHaveLength(0);
  });
});
