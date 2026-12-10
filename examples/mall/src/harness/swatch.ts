import { parseVenue } from '@wayfind-sdk/core';
import type { SpaceCategory, Venue, VenueCollection, VenueFeature } from '@wayfind-sdk/core';
import { localToLngLat } from '@wayfind-sdk/fixtures';
import { HARNESS_ORIGIN } from './frame.js';

const CATEGORIES: readonly SpaceCategory[] = ['unit', 'restroom', 'other', 'nonpublic', 'walkway', 'parking'];
const SIZE_M = 14;
const GAP_M = 10;
const LEVEL_ID = 'sw-l1';

function rectangle(x: number, y: number, w: number, h: number): Array<[number, number]> {
  const corners: Array<[number, number]> = [[x, y], [x + w, y], [x + w, y + h], [x, y + h], [x, y]];
  return corners.map(([cx, cy]) => localToLngLat(HARNESS_ORIGIN, cx, cy) as [number, number]);
}

/** Centre of swatch `index`, in local metres from the shared origin. */
export function swatchCentre(index: number): [number, number] {
  const column = index % 3;
  const row = Math.floor(index / 3);
  return [GAP_M + column * (SIZE_M + GAP_M) + SIZE_M / 2, GAP_M + row * (SIZE_M + GAP_M) + SIZE_M / 2];
}

/** One block per category on an otherwise empty level: the venue behind golden G07 and the colour tests. */
export function buildSwatchVenue(): Venue {
  const width = GAP_M + 3 * (SIZE_M + GAP_M);
  const height = GAP_M + 2 * (SIZE_M + GAP_M);
  const level: VenueFeature = {
    type: 'Feature',
    geometry: { type: 'Polygon', coordinates: [rectangle(0, 0, width, height)] },
    properties: { kind: 'level', id: LEVEL_ID, ordinal: 0, name: 'Swatches', shortName: 'S' },
  };
  const spaces = CATEGORIES.map((category, index): VenueFeature => {
    const [cx, cy] = swatchCentre(index);
    return {
      type: 'Feature',
      geometry: { type: 'Polygon', coordinates: [rectangle(cx - SIZE_M / 2, cy - SIZE_M / 2, SIZE_M, SIZE_M)] },
      properties: { kind: 'space', id: `sw-${category}`, levelId: LEVEL_ID, category, name: category },
    };
  });
  const collection: VenueCollection = {
    type: 'FeatureCollection',
    wayfind: { schema: 1, id: 'swatches', name: 'Category swatches', defaultLevelId: LEVEL_ID },
    features: [level, ...spaces],
  };
  return parseVenue(collection);
}

export const SWATCH_CATEGORIES = CATEGORIES;
