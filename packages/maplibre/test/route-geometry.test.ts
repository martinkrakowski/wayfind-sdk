import { distanceM, lineLengthM } from '@wayfind-sdk/core';
import type { LngLat, Route, RouteLeg } from '@wayfind-sdk/core';
import { describe, expect, it } from 'vitest';
import { buildRoutePlan, filletPolyline, legOffsetToFraction, progressToLeg, sliceAlong } from '../src/route/geometry.js';
import { segment, STEP } from './route-fakes.js';

/** An L-shaped line of 33.3 m and 22.2 m arms with a sharp corner between them. */
const ZIG: LngLat[] = [
  [0, 0],
  [0, 3 * STEP],
  [2 * STEP, 3 * STEP],
  [2 * STEP, 5 * STEP],
];

function leg(coords: LngLat[], levelId = 'L0'): RouteLeg {
  const distance = lineLengthM(coords);
  const end = { point: { position: coords[0] as LngLat, levelId }, nodeId: 'n', snapDistanceM: 0 };
  return { origin: end, destination: end, segments: [segment(levelId, coords, distance)], distanceM: distance, durationS: 1, stepFree: true };
}

function routeOf(...legs: RouteLeg[]): Route {
  return { legs, distanceM: legs.reduce((sum, l) => sum + l.distanceM, 0), durationS: 1, stepFree: true, levelIds: ['L0'] };
}

describe('filletPolyline', () => {
  it('keeps both endpoints', () => {
    const out = filletPolyline(ZIG, 0.75);
    expect(out[0]).toEqual(ZIG[0]);
    expect(out[out.length - 1]).toEqual(ZIG[3]);
  });

  it('changes the total length by under 2 percent', () => {
    const before = lineLengthM(ZIG);
    const after = lineLengthM(filletPolyline(ZIG, 0.75));
    expect(Math.abs(after - before) / before).toBeLessThan(0.02);
  });

  it('never cuts more than half a segment', () => {
    // 5 m arms and a 5 m radius: each corner may use at most 2.5 m of each arm.
    const arm = 0.000045;
    const short: LngLat[] = [[0, 0], [0, arm], [arm, arm], [arm, 2 * arm]];
    const out = filletPolyline(short, 5);
    const half = distanceM(short[0] as LngLat, short[1] as LngLat) / 2;
    // Nothing of the curve strays further than half an arm from its corner.
    for (const corner of [short[1], short[2]] as LngLat[]) {
      const nearest = Math.min(...out.map((p) => distanceM(p, corner)));
      expect(nearest).toBeGreaterThan(0);
      expect(nearest).toBeLessThanOrEqual(half);
    }
    expect(out[0]).toEqual(short[0]);
    expect(out.at(-1)).toEqual(short[3]);
  });

  it('leaves a straight line and a two-point line alone', () => {
    expect(filletPolyline([[0, 0], [0, STEP]], 1)).toEqual([[0, 0], [0, STEP]]);
    const straight = filletPolyline([[0, 0], [0, STEP], [0, 2 * STEP]], 1);
    expect(Math.abs(lineLengthM(straight) - distanceM([0, 0], [0, 2 * STEP]))).toBeLessThan(0.01);
  });

  it('does not round with a zero radius and tolerates repeated points', () => {
    expect(filletPolyline(ZIG, 0)).toEqual(ZIG);
    expect(filletPolyline([[0, 0], [0, 0], [0, STEP]], 1).length).toBeGreaterThanOrEqual(3);
  });
});

describe('sliceAlong', () => {
  const line: LngLat[] = [[0, 0], [0, STEP], [0, 2 * STEP]];
  it('returns the stretch between two offsets', () => {
    const out = sliceAlong(line, 5, 15);
    expect(out.length).toBe(3);
    expect(lineLengthM(out)).toBeCloseTo(10, 1);
  });
  it('covers the whole line from 0 to beyond the end', () => {
    expect(lineLengthM(sliceAlong(line, 0, 1000))).toBeCloseTo(lineLengthM(line), 3);
  });
  it('is empty for an empty or reversed range', () => {
    expect(sliceAlong(line, 10, 10)).toEqual([]);
    expect(sliceAlong(line, 10, 5)).toEqual([]);
    expect(sliceAlong(line, Number.NaN, 5)).toEqual([]);
  });
});

describe('progressToLeg', () => {
  const route = routeOf(leg([[0, 0], [0, 2 * STEP]]), leg([[0, 2 * STEP], [2 * STEP, 2 * STEP]]), leg([[2 * STEP, 2 * STEP], [2 * STEP, 5 * STEP]]));
  const plan = buildRoutePlan(route, 0.75);

  it('maps a global fraction to the leg and the fraction inside it, across three legs', () => {
    expect(plan.legs).toHaveLength(3);
    const lengths = plan.legs.map((l) => l.lengthM);
    const total = plan.totalM;
    const at = progressToLeg(plan, (lengths[0] as number + (lengths[1] as number) / 2) / total);
    expect(at.legIndex).toBe(1);
    expect(at.legFraction).toBeCloseTo(0.5, 2);
    expect(at.segmentIndex).toBe(1);
    expect(progressToLeg(plan, 0)).toMatchObject({ legIndex: 0, segmentIndex: 0, segmentFraction: 0 });
    const end = progressToLeg(plan, 1);
    expect(end).toMatchObject({ legIndex: 2, segmentIndex: 2 });
    expect(end.segmentFraction).toBeCloseTo(1, 9);
  });

  it('puts the boundary within 0.5 m of the requested distance for a two-leg route', () => {
    const two = buildRoutePlan(routeOf(leg([[0, 0], [0, 3 * STEP]]), leg([[0, 3 * STEP], [3 * STEP, 3 * STEP]])), 0.75);
    for (const fraction of [0.1, 0.5, 0.77, 0.99]) {
      const pos = progressToLeg(two, fraction);
      const seg = two.segments[pos.segmentIndex];
      const drawn = (seg?.startM ?? 0) + pos.segmentFraction * (seg?.lengthM ?? 0);
      expect(Math.abs(drawn - fraction * two.totalM)).toBeLessThan(0.5);
    }
  });

  it('clamps and tolerates NaN', () => {
    expect(progressToLeg(plan, -3).offsetM).toBe(0);
    expect(progressToLeg(plan, 4).offsetM).toBeCloseTo(plan.totalM);
    expect(progressToLeg(plan, Number.NaN).offsetM).toBe(0);
  });

  it('skips segments with no length and handles an empty plan', () => {
    expect(progressToLeg(buildRoutePlan(routeOf(), 1), 0.5)).toMatchObject({ segmentIndex: 0, segmentFraction: 0 });
  });

  it('draws an array of routes as one continuous route', () => {
    const joined = buildRoutePlan([routeOf(leg([[0, 0], [0, STEP]])), routeOf(leg([[0, STEP], [0, 2 * STEP]]))], 0.75);
    expect(joined.segments.map((s) => s.legIndex)).toEqual([0, 1]);
    expect(joined.segments[1]?.startM).toBeCloseTo(joined.segments[0]?.lengthM ?? 0, 6);
  });

  it('converts an offset inside a leg to a route fraction', () => {
    const half = (plan.legs[0]?.routeLengthM ?? 0) / 2;
    expect(legOffsetToFraction(plan, 0, half)).toBeCloseTo((plan.legs[0]?.lengthM ?? 0) / 2 / plan.totalM, 3);
    expect(legOffsetToFraction(plan, 9, 1)).toBe(0);
  });
});
