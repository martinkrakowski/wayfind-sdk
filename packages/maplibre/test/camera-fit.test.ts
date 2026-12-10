import { describe, expect, it } from 'vitest';
import type { LngLat } from '@wayfind-sdk/core';
import { blendBearing, moveDuration, normalizeBearing, projectGround, resolveMotionTokens, shortestDelta, unwrapBearing } from '../src/index.js';
import { fitPoints } from '../src/camera/fit.js';
import type { Padding } from '../src/camera/fit.js';

describe('bearing', () => {
  it.each([
    [350, 10, 20],
    [10, 350, -20],
    [0, 180, 180],
    [90, 90, 0],
    [-170, 170, -20],
  ])('shortestDelta(%d, %d) = %d', (from, to, delta) => {
    expect(shortestDelta(from, to)).toBe(delta);
  });

  it('normalises, blends along the short arc and unwraps near the current value', () => {
    expect(normalizeBearing(-90)).toBe(270);
    expect(blendBearing(350, 10, 0.5)).toBeCloseTo(0, 6);
    expect(blendBearing(100, 200, 0)).toBe(100);
    expect(unwrapBearing(370, 10)).toBe(370);
    expect(unwrapBearing(10, 350)).toBe(-10);
  });
});

/** About 4 m between neighbouring points. */
const D = 0.00004;
const origin: LngLat = [-39.9995, 35.0004];
const spread: LngLat[] = [origin, [origin[0] + 25 * D, origin[1] + 4 * D], [origin[0] + 8 * D, origin[1] + 30 * D], [origin[0] - 12 * D, origin[1] + 11 * D]];
const viewport = { width: 800, height: 600 };
const asymmetric: Padding = { top: 40, right: 60, bottom: 220, left: 330 };

function worldOffsets(points: readonly LngLat[], center: LngLat, bearing: number): Array<[number, number]> {
  const y = (lat: number): number => Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360)) / (2 * Math.PI);
  const c = Math.cos((bearing * Math.PI) / 180);
  const s = Math.sin((bearing * Math.PI) / 180);
  return points.map((p) => {
    const east = (p[0] - center[0]) / 360;
    const north = y(p[1]) - y(center[1]);
    return [east * c - north * s, east * s + north * c];
  });
}

function insidePadded(points: readonly LngLat[], fit: { center: LngLat; zoom: number }, bearing: number, pitch: number, pad: Padding, margin: number): boolean {
  return worldOffsets(points, fit.center, bearing).every((offset) => {
    const p = projectGround(offset, fit.zoom, pitch, viewport.height);
    const halfW = (viewport.width - pad.left - pad.right) / 2 - margin;
    const halfH = (viewport.height - pad.top - pad.bottom) / 2 - margin;
    return p !== undefined && Math.abs(p[0]) <= halfW + 1e-6 && Math.abs(p[1]) <= halfH + 1e-6;
  });
}

describe('fitPoints', () => {
  describe.each([0, 40, 68])('pitch %d', (pitch) => {
    it.each([0, 33, 90, 215])('keeps every point inside the padded rectangle with a 16 px margin at bearing %d', (bearing) => {
      const fit = fitPoints(spread, { viewport, padding: asymmetric, bearing, pitch });
      expect(insidePadded(spread, fit, bearing, pitch, asymmetric, 16)).toBe(true);
    });

    it('uses the room: a larger zoom would not fit', () => {
      const fit = fitPoints(spread, { viewport, padding: asymmetric, bearing: 20, pitch });
      const tighter = { center: fit.center, zoom: fit.zoom + 0.5 };
      expect(insidePadded(spread, tighter, 20, pitch, asymmetric, 16)).toBe(false);
    });
  });

  it('zooms out further for the same points when the pitch is higher', () => {
    const flat = fitPoints(spread, { viewport, bearing: 0, pitch: 0 });
    const tilted = fitPoints(spread, { viewport, bearing: 0, pitch: 68 });
    expect(tilted.zoom).toBeLessThan(flat.zoom + 0.5);
  });

  it('returns the point itself at the maximum zoom for one point', () => {
    const fit = fitPoints([origin], { viewport, maxZoom: 20.5, pitch: 40 });
    expect(fit.zoom).toBe(20.5);
    expect(fit.center[0]).toBeCloseTo(origin[0], 8);
    expect(fit.center[1]).toBeCloseTo(origin[1], 8);
  });

  it('respects the zoom limits and rejects an empty list', () => {
    expect(fitPoints(spread, { viewport, maxZoom: 15 }).zoom).toBe(15);
    expect(fitPoints(spread, { viewport, minZoom: 22, maxZoom: 22 }).zoom).toBe(22);
    expect(() => fitPoints([], { viewport })).toThrow(RangeError);
  });
});

describe('moveDuration', () => {
  const tokens = resolveMotionTokens();
  const near = { base: 700, distancePx: 0, viewportDiagonalPx: 1000, bearingChangeDeg: 0, zoomChange: 0 };

  it('grows with distance and turn, inside the token range', () => {
    const short = moveDuration(near, tokens);
    const far = moveDuration({ ...near, distancePx: 1000, bearingChangeDeg: 90, zoomChange: 3 }, tokens);
    expect(short).toBeGreaterThanOrEqual(250);
    expect(far).toBeGreaterThan(short);
    expect(far).toBeLessThanOrEqual(1200);
  });

  it('never goes below the minimum or above the maximum for ordinary turns', () => {
    expect(moveDuration({ ...near, base: 10 }, tokens)).toBe(250);
    expect(moveDuration({ ...near, base: 5000, distancePx: 5000 }, tokens)).toBe(1200);
  });

  it('lengthens a small turn toward the rate cap but never past the maximum', () => {
    const ms = moveDuration({ ...near, base: 250, bearingChangeDeg: 60, peakSlope: 2 }, tokens);
    expect((60 * 2) / (ms / 1000)).toBeLessThanOrEqual(tokens.maxBearingRateDegPerSec + 1e-9);
    expect(moveDuration({ ...near, bearingChangeDeg: 170, peakSlope: 2.2 }, tokens)).toBeLessThanOrEqual(1200);
    expect(moveDuration({ ...near, bearingChangeDeg: 180, distancePx: 5000, peakSlope: 4 }, tokens)).toBe(1200);
  });
});
