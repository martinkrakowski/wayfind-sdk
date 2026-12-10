import type { LngLat, VenueCollection } from '@wayfind-sdk/core';
import { GREENFIELD_COMMONS_BEARING, GREENFIELD_COMMONS_ORIGIN, localToLngLat } from '@wayfind-sdk/fixtures';

/**
 * The scene harness works in a frame of its own: the venue on a bare grid at 35 N, 40 W, aligned to north.
 * Every golden and every numeric visual test was authored there, and what they pin is how the venue is
 * drawn, not where on Earth it stands. `toHarnessFrame` moves the fixture from its real site (Downsview,
 * rotated by GREENFIELD_COMMONS_BEARING) into that frame, so moving the fixture does not move a pixel.
 */
export const HARNESS_ORIGIN: LngLat = [-40, 35];

const RAD = Math.PI / 180;
const EARTH_RADIUS_M = 6371008.8;

function toLocal([lng, lat]: LngLat): [number, number] {
  const [lng0, lat0] = GREENFIELD_COMMONS_ORIGIN;
  const east = (lng - lng0) * RAD * EARTH_RADIUS_M * Math.cos(lat0 * RAD);
  const north = (lat - lat0) * RAD * EARTH_RADIUS_M;
  const t = GREENFIELD_COMMONS_BEARING * RAD;
  return [east * Math.cos(t) - north * Math.sin(t), east * Math.sin(t) + north * Math.cos(t)];
}

function convert(node: unknown): unknown {
  if (!Array.isArray(node)) return node;
  if (typeof node[0] === 'number') {
    const [x, y] = toLocal([node[0], node[1] as number]);
    return localToLngLat(HARNESS_ORIGIN, x, y);
  }
  return node.map(convert);
}

export function toHarnessFrame(collection: VenueCollection): VenueCollection {
  return {
    ...collection,
    features: collection.features.map((f) => (f.geometry === null ? f : { ...f, geometry: { ...f.geometry, coordinates: convert(f.geometry.coordinates) } })),
  } as VenueCollection;
}
