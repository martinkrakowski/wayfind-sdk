import type { LngLat } from '@wayfind-sdk/core';

const EARTH_RADIUS_M = 6371008.8;
const DEG_PER_RAD = 180 / Math.PI;

function round7(value: number): number {
  return Math.round(value * 1e7) / 1e7;
}

/** Converts local metres (x east, y north) from an origin to [lng, lat], rounded to 7 decimals. */
export function localToLngLat(origin: LngLat, xM: number, yM: number): LngLat {
  const [lng0, lat0] = origin;
  const lat = lat0 + (yM / EARTH_RADIUS_M) * DEG_PER_RAD;
  const lng = lng0 + (xM / (EARTH_RADIUS_M * Math.cos((lat0 * Math.PI) / 180))) * DEG_PER_RAD;
  return [round7(lng), round7(lat)];
}
