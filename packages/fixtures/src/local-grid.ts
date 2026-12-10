import type { LngLat } from '@wayfind-sdk/core';

const EARTH_RADIUS_M = 6371008.8;
const DEG_PER_RAD = 180 / Math.PI;

function round7(value: number): number {
  return Math.round(value * 1e7) / 1e7;
}

/**
 * Converts local metres (x east, y north) from an origin to [lng, lat], rounded to 7 decimals.
 * `bearingDeg` turns the whole grid clockwise about the origin: the local +y axis then points
 * `bearingDeg` degrees clockwise from true north (default 0, grid aligned to north).
 */
export function localToLngLat(origin: LngLat, xM: number, yM: number, bearingDeg = 0): LngLat {
  const [lng0, lat0] = origin;
  const t = (bearingDeg * Math.PI) / 180;
  const east = xM * Math.cos(t) + yM * Math.sin(t);
  const north = yM * Math.cos(t) - xM * Math.sin(t);
  const lat = lat0 + (north / EARTH_RADIUS_M) * DEG_PER_RAD;
  const lng = lng0 + (east / (EARTH_RADIUS_M * Math.cos((lat0 * Math.PI) / 180))) * DEG_PER_RAD;
  return [round7(lng), round7(lat)];
}
