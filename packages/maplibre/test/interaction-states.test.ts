import { parseVenue } from '@wayfind-sdk/core';
import { greenfieldCommons } from '@wayfind-sdk/fixtures';
import { describe, expect, it } from 'vitest';
import { focusRingData, UnitStates } from '../src/interaction/states.js';
import type { StatesHost } from '../src/interaction/states.js';
import { MotionPolicy } from '../src/motion/policy.js';
import { lightTheme } from '../src/theme/index.js';

const venue = parseVenue(greenfieldCommons);
const UNIT = 'sp-oakmere-optical';
const OTHER = 'sp-aldermoor-fenwick';
const { liftM } = lightTheme.interaction;

function rig(options: { ring?: boolean; reduced?: boolean } = {}) {
  const writes: Array<[string, Record<string, unknown>]> = [];
  const rings: Array<{ features: unknown[] }> = [];
  const frames: Array<(now: number) => void> = [];
  const host: StatesHost = {
    setState: (id, state) => writes.push([id, state]),
    setRing: (data) => rings.push(data),
    policy: new MotionPolicy(options.reduced === false ? 'full' : 'reduced'),
    tokens: () => lightTheme,
    ring: options.ring ?? true,
  };
  return { states: new UnitStates(venue, host), writes, rings, frames };
}

const lastLift = (writes: Array<[string, Record<string, unknown>]>, id: string): unknown => writes.filter(([w, s]) => w === id && 'lift' in s).at(-1)?.[1].lift;

describe('interaction: unit states', () => {
  it('selecting a unit marks it, lifts it and clears the previous one', () => {
    const { states, writes } = rig();
    states.select(UNIT);
    expect(states.selected).toBe(UNIT);
    expect(writes).toContainEqual([UNIT, { selected: true }]);
    expect(lastLift(writes, UNIT)).toBe(liftM);
    states.select(OTHER);
    expect(writes).toContainEqual([UNIT, { selected: false }]);
    expect(lastLift(writes, UNIT)).toBe(0);
    expect(lastLift(writes, OTHER)).toBe(liftM);
    states.select(null);
    expect(states.selected).toBeNull();
    expect(lastLift(writes, OTHER)).toBe(0);
  });

  it('the lift is animated: it passes through values between 0 and the full lift', () => {
    const pending: Array<(now: number) => void> = [];
    const originalRaf = globalThis.requestAnimationFrame;
    globalThis.requestAnimationFrame = ((cb: (now: number) => void) => pending.push(cb)) as unknown as typeof requestAnimationFrame;
    try {
      const { states, writes } = rig({ reduced: false });
      states.select(UNIT);
      expect(lastLift(writes, UNIT)).toBeUndefined();
      pending.shift()?.(0);
      pending.shift()?.(lightTheme.interaction.liftMs / 2);
      const middle = lastLift(writes, UNIT) as number;
      expect(middle).toBeGreaterThan(0);
      expect(middle).toBeLessThan(liftM);
      pending.shift()?.(lightTheme.interaction.liftMs);
      expect(lastLift(writes, UNIT)).toBe(liftM);
    } finally {
      globalThis.requestAnimationFrame = originalRaf;
    }
  });

  it('flat mode writes no lift and draws no ring', () => {
    const { states, writes, rings } = rig({ ring: false });
    states.select(UNIT);
    states.focus(UNIT);
    expect(writes.some(([, state]) => 'lift' in state)).toBe(false);
    expect(rings).toEqual([]);
  });

  it('focusing draws a ring around the unit and clearing it empties the ring', () => {
    const { states, rings } = rig();
    states.focus(UNIT);
    expect(states.focused).toBe(UNIT);
    expect(rings.at(-1)?.features.length).toBeGreaterThan(0);
    states.focus(null);
    expect(rings.at(-1)?.features).toEqual([]);
  });

  it('the focus ring is a footprint with a hole, standing proud of a selected unit by its lift', () => {
    const space = venue.space(UNIT);
    if (!space) throw new Error('fixture unit missing');
    const plain = focusRingData(space, lightTheme);
    const lifted = focusRingData(space, lightTheme, liftM);
    const heightOfRing = (data: typeof plain): number => Number(data.features[0]?.properties?.height);
    const geometry = plain.features[0]?.geometry as { coordinates: unknown[] };
    expect(geometry.coordinates).toHaveLength(2);
    expect(heightOfRing(lifted) - heightOfRing(plain)).toBeCloseTo(liftM);
  });

  it('disabling drops the selection when the selected unit becomes disabled', () => {
    const { states, writes } = rig();
    states.select(UNIT);
    expect(states.setDisabled([OTHER])).toBe(false);
    expect(states.isDisabled(OTHER)).toBe(true);
    expect(states.setDisabled([UNIT])).toBe(true);
    expect(states.selected).toBeNull();
    expect(writes).toContainEqual([OTHER, { disabled: false }]);
    expect(writes).toContainEqual([UNIT, { disabled: true }]);
  });
});
