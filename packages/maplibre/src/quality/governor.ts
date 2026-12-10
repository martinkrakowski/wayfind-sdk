import { lowerTier, pixelRatioFor, TIER_SETTINGS } from './tiers.js';
import type { QualityTier } from './tiers.js';

/** The tier and pixel ratio in force after a change; the tier is the old one when only the resolution moved. */
export interface GovernorChange {
  tier: QualityTier;
  pixelRatio: number;
}

/** Frames per decision. */
export const GOVERNOR_WINDOW = 60;
/** 95th-percentile frame time above which the governor steps down (quality bar B1). */
export const GOVERNOR_BUDGET_MS = 22;
/** A step up needs the predicted p95 at the higher ratio to stay under this share of the budget. */
const RECOVER_SHARE = 0.8;
/** Consecutive calm windows needed before resolution comes back. Any change restarts the count, which is the cooldown. */
const CALM_WINDOWS = 4;
const STEP = 0.25;
/** One frame longer than this is clamped, so a single hitch (a style load, a GC) cannot decide a window. */
const HITCH_MS = 100;
/** Resolution never goes below one canvas pixel per CSS pixel; below that, effects are dropped instead. */
const FLOOR_RATIO = 1;

/** Index of the 95th percentile in a sorted window of `GOVERNOR_WINDOW` frames: ceil(0.95 * 60) - 1. */
const P95_INDEX = 56;

export interface Governor {
  /** Feed one frame time (ms). Returns a change when this frame completes a window that calls for one. */
  push(frameMs: number): GovernorChange | undefined;
  /** Forget the frames of a move that has ended, so two moves never share a window. */
  reset(): void;
}

/**
 * Watches frame times while the camera moves and lowers quality when frames run long, then gives resolution back
 * slowly. It never raises the tier (effects stay off once dropped). Stepping down takes one bad window; stepping up
 * takes several calm ones in a row, counted again after any change, and a predicted fit (frame time grows with the
 * square of the ratio), so resolution cannot oscillate.
 */
export function createGovernor(start: { tier: QualityTier; devicePixelRatio: number }): Governor {
  let frames: number[] = [];
  let calm = 0;
  let { tier } = start;
  let ratio = pixelRatioFor(tier, start.devicePixelRatio);

  const settled = (change: GovernorChange): GovernorChange => {
    calm = 0;
    return change;
  };

  const up = (p95: number): GovernorChange | undefined => {
    const limit = GOVERNOR_BUDGET_MS * RECOVER_SHARE;
    calm = p95 <= limit ? calm + 1 : 0;
    const next = Math.min(pixelRatioFor(tier, start.devicePixelRatio), ratio + STEP);
    if (calm < CALM_WINDOWS || next <= ratio || p95 * (next / ratio) ** 2 > limit) return undefined;
    ratio = next;
    return settled({ tier, pixelRatio: next });
  };

  const down = (): GovernorChange | undefined => {
    if (ratio - STEP >= FLOOR_RATIO - 1e-9) {
      ratio -= STEP;
      return settled({ tier, pixelRatio: ratio });
    }
    const lower = lowerTier(tier);
    if (!lower) return undefined;
    tier = lower;
    ratio = Math.min(ratio, TIER_SETTINGS[lower].pixelRatioCap);
    return settled({ tier, pixelRatio: ratio });
  };

  return {
    push(frameMs) {
      frames.push(Math.min(frameMs, HITCH_MS));
      if (frames.length < GOVERNOR_WINDOW) return undefined;
      const p95 = [...frames].sort((a, b) => a - b)[P95_INDEX]!;
      frames = [];
      return p95 > GOVERNOR_BUDGET_MS ? down() : up(p95);
    },
    reset() {
      frames = [];
    },
  };
}
