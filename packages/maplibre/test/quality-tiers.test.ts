import { describe, expect, it } from 'vitest';
import { detectTier } from '../src/quality/detect.js';
import { lowerTier, pixelRatioFor, TIER_SETTINGS } from '../src/quality/tiers.js';

describe('tiers', () => {
  it('turns on what the brief table says, tier by tier', () => {
    const { high, balanced, low } = TIER_SETTINGS;
    expect([high.msaa, balanced.msaa, low.msaa]).toEqual([true, true, false]);
    expect([high.pixelRatioCap, balanced.pixelRatioCap, low.pixelRatioCap]).toEqual([2, 1.5, 1]);
    expect([high.rimCaps, balanced.rimCaps, low.rimCaps]).toEqual([true, true, false]);
    expect([high.ghostFloors, balanced.ghostFloors, low.ghostFloors]).toEqual([true, true, false]);
    expect([high.routeGlow, balanced.routeGlow, low.routeGlow]).toEqual([true, true, false]);
    expect([high.routeSheen, balanced.routeSheen, low.routeSheen]).toEqual([true, false, false]);
    expect([high.markerOcclusion, balanced.markerOcclusion, low.markerOcclusion]).toEqual([true, true, false]);
  });

  it('steps down high, balanced, low and stops', () => {
    expect(lowerTier('high')).toBe('balanced');
    expect(lowerTier('balanced')).toBe('low');
    expect(lowerTier('low')).toBeUndefined();
  });

  it('caps the pixel ratio by tier and never goes below 1', () => {
    expect(pixelRatioFor('high', 3)).toBe(2);
    expect(pixelRatioFor('balanced', 3)).toBe(1.5);
    expect(pixelRatioFor('low', 3)).toBe(1);
    expect(pixelRatioFor('high', 1.25)).toBe(1.25);
    expect(pixelRatioFor('high', 0.5)).toBe(1);
  });
});

describe('detectTier', () => {
  it('starts a device with no hints on high', () => {
    expect(detectTier({})).toBe('high');
  });

  it('starts weak devices lower', () => {
    expect(detectTier({ deviceMemoryGb: 8, hardwareConcurrency: 8, devicePixelRatio: 2 })).toBe('high');
    expect(detectTier({ deviceMemoryGb: 4 })).toBe('balanced');
    expect(detectTier({ hardwareConcurrency: 4 })).toBe('balanced');
    expect(detectTier({ coarsePointer: true, devicePixelRatio: 3 })).toBe('balanced');
    expect(detectTier({ coarsePointer: true, devicePixelRatio: 2 })).toBe('high');
    expect(detectTier({ deviceMemoryGb: 2 })).toBe('low');
    expect(detectTier({ hardwareConcurrency: 2 })).toBe('low');
  });
});
