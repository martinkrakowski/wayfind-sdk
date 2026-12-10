import { merge } from '../merge.js';
import type { DeepPartial } from '../theme/types.js';

export type Bezier = readonly [number, number, number, number];

/** Every duration, easing curve and camera preset the SDK moves with. */
export interface MotionTokens {
  easing: { standard: Bezier; emphasized: Bezier };
  duration: {
    zoomStep: number;
    focus: number;
    step: number;
    overview: number;
    walking: number;
    floor: number;
    progress: number;
    /** A floor switch under reduced motion: an opacity fade no longer than this. */
    reducedFade: number;
    min: number;
    max: number;
  };
  camera: {
    overview: { pitch: number };
    step: { pitch: number; maxZoom: number };
    walking: { pitch: number; zoom: number };
    unit: { maxZoom: number };
  };
  /** How far an incoming floor slides in from, in CSS px; 0 under reduced motion. */
  floorSlidePx: number;
  maxBearingRateDegPerSec: number;
  /** 0..1 blend of a step's bearing toward the outgoing heading. */
  anticipation: number;
  paddingDebounceMs: number;
  pulsePeriodMs: number;
}

export const defaultMotionTokens: MotionTokens = {
  easing: { standard: [0.4, 0, 0.2, 1], emphasized: [0.3, 0, 0.3, 1] },
  duration: { zoomStep: 250, focus: 900, step: 700, overview: 600, walking: 900, floor: 280, progress: 400, reducedFade: 150, min: 250, max: 1200 },
  camera: { overview: { pitch: 45 }, step: { pitch: 40, maxZoom: 20.5 }, walking: { pitch: 68, zoom: 21.5 }, unit: { maxZoom: 19.5 } },
  floorSlidePx: 12,
  maxBearingRateDegPerSec: 120,
  anticipation: 0.35,
  paddingDebounceMs: 120,
  pulsePeriodMs: 1800,
};

/** Defaults with overrides merged in. Inputs are not mutated. */
export function resolveMotionTokens(overrides: DeepPartial<MotionTokens> = {}): MotionTokens {
  return merge(structuredClone(defaultMotionTokens), overrides) as MotionTokens;
}
