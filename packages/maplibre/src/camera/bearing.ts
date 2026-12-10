export { bearingDeg as bearingBetween } from '@wayfind-sdk/core';

/** `degrees` folded into [0, 360). */
export function normalizeBearing(degrees: number): number {
  return ((degrees % 360) + 360) % 360;
}

/** Signed shortest turn from `from` to `to`, in (-180, 180]. */
export function shortestDelta(from: number, to: number): number {
  const delta = normalizeBearing(to - from);
  return delta > 180 ? delta - 360 : delta;
}

/** The bearing `t` of the way from `from` to `to` along the shortest arc, in [0, 360). */
export function blendBearing(from: number, to: number, t: number): number {
  return normalizeBearing(from + shortestDelta(from, to) * t);
}

/** `target` expressed as a number near `current`, so an animation takes the short way round and never overshoots. */
export function unwrapBearing(current: number, target: number): number {
  return current + shortestDelta(current, target);
}
