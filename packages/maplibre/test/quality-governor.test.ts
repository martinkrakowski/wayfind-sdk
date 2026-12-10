import { describe, expect, it } from 'vitest';
import { GOVERNOR_BUDGET_MS, GOVERNOR_WINDOW, createGovernor } from '../src/quality/governor.js';
import type { Governor } from '../src/quality/governor.js';
import type { GovernorChange } from '../src/quality/governor.js';

/** Feed one whole window of equal frames and return what the governor decided. */
function window(governor: Governor, frameMs: number): GovernorChange | undefined {
  let change: GovernorChange | undefined;
  for (let i = 0; i < GOVERNOR_WINDOW; i++) change = governor.push(frameMs) ?? change;
  return change;
}
const SLOW = GOVERNOR_BUDGET_MS + 6;
const FAST = 8;

describe('createGovernor', () => {
  it('decides only when a window is full', () => {
    const governor = createGovernor({ tier: 'high', devicePixelRatio: 2 });
    for (let i = 0; i < GOVERNOR_WINDOW - 1; i++) expect(governor.push(SLOW)).toBeUndefined();
    expect(governor.push(SLOW)).toEqual({ tier: 'high', pixelRatio: 1.75 });
  });

  it('lowers resolution step by step, then drops effects tier by tier, then stops at low', () => {
    const governor = createGovernor({ tier: 'high', devicePixelRatio: 2 });
    const seen = Array.from({ length: 8 }, () => window(governor, SLOW));
    expect(seen).toEqual([
      { tier: 'high', pixelRatio: 1.75 },
      { tier: 'high', pixelRatio: 1.5 },
      { tier: 'high', pixelRatio: 1.25 },
      { tier: 'high', pixelRatio: 1 },
      { tier: 'balanced', pixelRatio: 1 },
      { tier: 'low', pixelRatio: 1 },
      undefined,
      undefined,
    ]);
  });

  it('drops a tier when resolution is already at the floor', () => {
    const governor = createGovernor({ tier: 'balanced', devicePixelRatio: 1 });
    expect(window(governor, SLOW)).toEqual({ tier: 'low', pixelRatio: 1 });
    expect(window(governor, SLOW)).toBeUndefined();
  });

  it('does not react to a single hitch', () => {
    const governor = createGovernor({ tier: 'high', devicePixelRatio: 2 });
    for (let i = 0; i < GOVERNOR_WINDOW - 1; i++) governor.push(FAST);
    expect(governor.push(5000)).toBeUndefined();
  });

  it('keeps a move from sharing a window with the next one', () => {
    const governor = createGovernor({ tier: 'high', devicePixelRatio: 2 });
    for (let i = 0; i < GOVERNOR_WINDOW - 1; i++) governor.push(SLOW);
    governor.reset();
    expect(governor.push(SLOW)).toBeUndefined();
  });

  it('gives resolution back only after calm windows, a cooldown and a predicted fit', () => {
    const governor = createGovernor({ tier: 'high', devicePixelRatio: 2 });
    expect(window(governor, SLOW)).toEqual({ tier: 'high', pixelRatio: 1.75 });
    const results = Array.from({ length: 5 }, () => window(governor, FAST));
    expect(results.slice(0, 3).every((r) => r === undefined)).toBe(true);
    expect(results[3]).toEqual({ tier: 'high', pixelRatio: 2 });
  });

  it('does not oscillate: a frame time that would break the budget at the higher ratio stays put', () => {
    const governor = createGovernor({ tier: 'high', devicePixelRatio: 2 });
    window(governor, SLOW);
    // 15 ms at 1.75 predicts 15 * (2/1.75)^2 = 19.6 ms, over 80% of the budget: never step back up.
    for (let i = 0; i < 12; i++) expect(window(governor, 15)).toBeUndefined();
  });

  it('never restores more than the device or the tier allows, and never raises the tier', () => {
    const governor = createGovernor({ tier: 'balanced', devicePixelRatio: 3 });
    expect(window(governor, SLOW)).toEqual({ tier: 'balanced', pixelRatio: 1.25 });
    const ups = Array.from({ length: 20 }, () => window(governor, 4)).filter(Boolean);
    expect(ups.map((c) => c?.pixelRatio)).toEqual([1.5]);
    expect(ups.every((c) => c?.tier === 'balanced')).toBe(true);
  });
});
