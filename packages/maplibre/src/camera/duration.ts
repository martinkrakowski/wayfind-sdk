import type { MotionTokens } from '../motion/tokens.js';

export interface MoveShape {
  base: number;
  /** Screen distance the centre travels, in CSS px. */
  distancePx: number;
  viewportDiagonalPx: number;
  bearingChangeDeg: number;
  zoomChange: number;
  /** Steepest slope of the easing curve (see `peakSlope`). Default 1: a linear move. */
  peakSlope?: number;
}

const BASE_SHARE = 0.5;
const DISTANCE_SHARE = 0.5;
const BEARING_SHARE = 0.25;
const ZOOM_SHARE = 0.25;
const FULL_ZOOM_CHANGE = 4;

/**
 * Scale a move's base duration by how far it goes and how much it turns, clamp to the token range, then
 * lengthen it toward the bearing-rate cap (a comfort target, measured at the fastest point of the curve), and clamp
 * again: the maximum duration always wins, so a large turn may exceed the cap.
 */
export function moveDuration(shape: MoveShape, tokens: MotionTokens): number {
  const distance = Math.min(1, shape.distancePx / Math.max(1, shape.viewportDiagonalPx));
  const turn = Math.min(1, Math.abs(shape.bearingChangeDeg) / 180);
  const zoom = Math.min(1, Math.abs(shape.zoomChange) / FULL_ZOOM_CHANGE);
  const factor = BASE_SHARE + DISTANCE_SHARE * distance + BEARING_SHARE * turn + ZOOM_SHARE * zoom;
  const { min, max } = tokens.duration;
  const scaled = Math.min(max, Math.max(min, shape.base * factor));
  const rateLimited = ((Math.abs(shape.bearingChangeDeg) * (shape.peakSlope ?? 1)) / tokens.maxBearingRateDegPerSec) * 1000;
  return Math.min(max, Math.max(scaled, rateLimited));
}
