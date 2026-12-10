import { parseVenue, createLocalRouter } from '@wayfind-sdk/core';
import type { LngLat, Route } from '@wayfind-sdk/core';
import { greenfieldCommons } from '@wayfind-sdk/fixtures';
import { describe, expect, it } from 'vitest';
import { metresBetween } from '../src/floors/local.js';
import { buildRoutePlan } from '../src/route/geometry.js';
import { ribbonStrips, routeRibbon } from '../src/route/ribbon.js';
import type { RibbonOptions } from '../src/route/ribbon.js';

const venue = parseVenue(greenfieldCommons);
const ORIGIN: LngLat = [-40, 35];
const north = (metres: number): LngLat => [ORIGIN[0], ORIGIN[1] + metres / 111_195];
const east = (metres: number): LngLat => [ORIGIN[0] + metres / (111_195 * Math.cos((35 * Math.PI) / 180)), ORIGIN[1]];

const heights: Record<string, number> = { 'level-p1': -8, 'level-l1': 0, 'level-l2': 8 };
const options: RibbonOptions = { widthM: 1.4, thicknessM: 0.3, offsetOf: (id) => heights[id] ?? 0 };

/** Signed area of a ring in square metres: positive when counter-clockwise. */
function areaM2(ring: ReadonlyArray<readonly [number, number]>): number {
  const pts = ring.map((p) => metresBetween(ORIGIN, [p[0], p[1]]));
  let sum = 0;
  for (let i = 1; i < pts.length; i++) sum += (pts[i - 1]![0] * pts[i]![1]) - (pts[i]![0] * pts[i - 1]![1]);
  return sum / 2;
}

describe('ribbonStrips', () => {
  it('makes one closed counter-clockwise rectangle per edge', () => {
    const rings = ribbonStrips([ORIGIN, north(10), [east(6)[0], north(10)[1]]], 1.4);
    expect(rings).toHaveLength(2);
    for (const ring of rings) {
      expect(ring).toHaveLength(5);
      expect(ring[0]).toEqual(ring[4]);
      expect(areaM2(ring)).toBeGreaterThan(0);
    }
  });

  it('keeps the width constant along a bent line', () => {
    const corner = north(10);
    const far: LngLat = [corner[0] + 8 / (111_195 * Math.cos((35 * Math.PI) / 180)), corner[1]];
    for (const ring of ribbonStrips([ORIGIN, corner, far], 1.4)) {
      const [a, b, , d] = ring.map((p) => metresBetween(ORIGIN, [p[0], p[1]]));
      const across = Math.hypot(d![0] - a![0], d![1] - a![1]);
      const along = Math.hypot(b![0] - a![0], b![1] - a![1]);
      expect(across).toBeCloseTo(1.4, 2);
      expect(along).toBeGreaterThan(across);
    }
  });

  it('reaches half a width past each end so corners overlap', () => {
    const [ring] = ribbonStrips([ORIGIN, north(10)], 2);
    const start = metresBetween(ORIGIN, [ring![0]![0], ring![0]![1]]);
    expect(start[1]).toBeCloseTo(-1, 2);
    expect(areaM2(ring!)).toBeCloseTo(12 * 2, 1);
  });

  it('skips an edge with no length', () => {
    expect(ribbonStrips([ORIGIN, ORIGIN, north(5)], 1)).toHaveLength(1);
    expect(ribbonStrips([ORIGIN], 1)).toEqual([]);
  });
});

function twoLevelRoute(): Route {
  const result = createLocalRouter(venue).routeSync({ origin: 'sp-p1-a', destination: 'sp-cobalt-dental' });
  if (!result.ok) throw new Error(result.message);
  return result.route;
}

describe('routeRibbon', () => {
  const route = twoLevelRoute();
  const plan = buildRoutePlan(route, 0.75);

  it('draws each segment at its level height, as thin extrusions', () => {
    const features = routeRibbon(plan, 0, options);
    expect(features.length).toBeGreaterThan(plan.segments.length);
    for (const feature of features) {
      const { base, top, levelId } = feature.properties;
      expect(top).toBeGreaterThan(base);
      expect(base).toBeGreaterThanOrEqual(Math.min(heights[levelId] ?? 0, ...Object.values(heights)));
    }
    const levels = new Set(features.map((f) => f.properties.levelId));
    expect(levels.size).toBeGreaterThan(1);
  });

  it('is all remaining at progress 0 and all walked at progress 1', () => {
    expect(routeRibbon(plan, 0, options).every((f) => f.properties.walked === 0)).toBe(true);
    expect(routeRibbon(plan, 1, options).every((f) => f.properties.walked === 1)).toBe(true);
  });

  it('splits walked and remaining at the progress boundary', () => {
    const features = routeRibbon(plan, 0.5, options);
    const walked = features.filter((f) => f.properties.walked === 1);
    const remaining = features.filter((f) => f.properties.walked === 0);
    expect(walked.length).toBeGreaterThan(0);
    expect(remaining.length).toBeGreaterThan(0);
  });

  it('joins the levels with a column that spans both floors', () => {
    const features = routeRibbon(plan, 0, options);
    const spans = features.filter((f) => f.properties.top - f.properties.base > options.thicknessM + 1);
    expect(spans.length).toBeGreaterThan(0);
    for (const column of spans) expect(column.properties.top - column.properties.base).toBeCloseTo(8 + options.thicknessM, 5);
  });

  it('is empty for an empty plan', () => {
    expect(routeRibbon({ segments: [], totalM: 0, legs: [] }, 0.5, options)).toEqual([]);
  });
});
