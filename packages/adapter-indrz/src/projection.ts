import type { LngLat } from '@wayfind-sdk/core';

/** Radius of the sphere used by EPSG:3857 (Web Mercator), in metres. */
const MERCATOR_RADIUS_M = 6378137;
const MAX_MERCATOR_LAT = 85.0511287798066;
const DEG_PER_RAD = 180 / Math.PI;

export type SourceCrs = 'EPSG:3857' | 'EPSG:4326';

/** EPSG:3857 metres to WGS84 `[lng, lat]`. */
export function mercatorToLngLat(x: number, y: number): LngLat {
  const lng = (x / MERCATOR_RADIUS_M) * DEG_PER_RAD;
  const lat = (2 * Math.atan(Math.exp(y / MERCATOR_RADIUS_M)) - Math.PI / 2) * DEG_PER_RAD;
  return [lng, lat];
}

/** WGS84 `[lng, lat]` to EPSG:3857 metres. Latitude is clamped to the Web Mercator limit. */
export function lngLatToMercator(position: LngLat): [x: number, y: number] {
  const lat = Math.max(-MAX_MERCATOR_LAT, Math.min(MAX_MERCATOR_LAT, position[1]));
  const x = (position[0] / DEG_PER_RAD) * MERCATOR_RADIUS_M;
  const y = Math.log(Math.tan(Math.PI / 4 + lat / DEG_PER_RAD / 2)) * MERCATOR_RADIUS_M;
  return [x, y];
}

/** True when a pair cannot be degrees, so it must be metres. */
export function looksProjected(x: number, y: number): boolean {
  return Math.abs(x) > 180 || Math.abs(y) > 90;
}

/** Converts one coordinate pair from `crs` to WGS84. */
export function toLngLat(x: number, y: number, crs: SourceCrs): LngLat {
  return crs === 'EPSG:3857' ? mercatorToLngLat(x, y) : [x, y];
}
