import type { LngLat } from '@wayfind-sdk/core';

const M_PER_DEG = (6371008.8 * Math.PI) / 180;
const DEG = Math.PI / 180;

export type Xy = readonly [x: number, y: number];
export type Ring = Array<[number, number]>;

/** Metres east and north of `from` to `to`. Flat-earth, which is exact enough across a building. */
export function metresBetween(from: LngLat, to: LngLat): Xy {
  return [(to[0] - from[0]) * Math.cos(from[1] * DEG) * M_PER_DEG, (to[1] - from[1]) * M_PER_DEG];
}

/** The point `east` and `north` metres from `origin`. */
export function offsetBy(origin: LngLat, east: number, north: number): [number, number] {
  return [origin[0] + east / (Math.cos(origin[1] * DEG) * M_PER_DEG), origin[1] + north / M_PER_DEG];
}

/** A closed counter-clockwise ring around the straight line `from` to `to`, `width` metres wide, `extend` metres longer at each end. */
export function strip(from: LngLat, to: LngLat, width: number, extend = 0): Ring {
  const [dx, dy] = metresBetween(from, to);
  const length = Math.hypot(dx, dy) || 1;
  const ux = dx / length;
  const uy = dy / length;
  const half = width / 2;
  const corner = (along: number, across: number): [number, number] => offsetBy(from, ux * along - uy * across, uy * along + ux * across);
  const end = length + extend;
  return [corner(-extend, -half), corner(end, -half), corner(end, half), corner(-extend, half), corner(-extend, -half)];
}

/** A closed counter-clockwise square of side `side` metres centred on `centre`. */
export function square(centre: LngLat, side: number): Ring {
  const half = side / 2;
  return [offsetBy(centre, -half, -half), offsetBy(centre, half, -half), offsetBy(centre, half, half), offsetBy(centre, -half, half), offsetBy(centre, -half, -half)];
}
