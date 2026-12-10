import { localize } from '@wayfind-sdk/core';
import type { LevelId, Space, Venue } from '@wayfind-sdk/core';
import type { Feature, Point } from 'geojson';
import { heightOf } from '../geometry/derive.js';
import type { WayfindTheme } from '../theme/types.js';
import { amenityFeatures, pointFeature } from './amenities.js';
import { poleOfInaccessibility } from './pole.js';

export type LabelKind = 'unit' | 'amenity' | 'entrance';

export interface LabelProps {
  id: string;
  levelId: LevelId;
  kind: LabelKind;
  text: string;
  /** Icon image id, for amenities and entrances. Empty for plain text labels. */
  icon: string;
  /** Smallest zoom at which the unit is wide enough on screen to hold the text. */
  minZoom: number;
  /** Lower sorts first and wins placement. */
  sortKey: number;
  /** Metres above the floor the label sits at (the roof of the block under it). */
  height: number;
}
export type LabelFeature = Feature<Point, LabelProps>;

/** Map zoom 0 covers 78271.5 m per pixel at the equator (512 px tiles). */
const METRES_PER_PX_AT_ZOOM_0 = 78_271.517;
/** Average glyph advance in em, for a sans face. */
const CHAR_EM = 0.58;
/** The size the fit test is made at: the smallest text the quality bar allows. */
export const MIN_TEXT_PX = 12;
const MAX_ZOOM = 24;

/**
 * The smallest zoom at which a unit `widthM` wide holds `chars` characters of text. Long names wrap at
 * `maxWidthEm`, so the width a name needs stops growing there.
 */
export function labelMinZoom(widthM: number, chars: number, latitude: number, theme: Pick<WayfindTheme, 'type' | 'lod'>): number {
  const needPx = Math.min(chars * CHAR_EM, theme.type.maxWidthEm) * MIN_TEXT_PX;
  const metresPerPx = widthM / needPx;
  const zoom = Math.log2((METRES_PER_PX_AT_ZOOM_0 * Math.cos((latitude * Math.PI) / 180)) / metresPerPx);
  return Math.min(MAX_ZOOM, Math.max(theme.lod.blockMinZoom, Math.round(zoom * 4) / 4 + 0.25));
}

/**
 * Everything the label source holds, for every level: text label points for spaces, at their pole of inaccessibility,
 * then amenity icons and entrances. `textOf` decides which spaces get a label and what it says; spaces an amenity icon
 * already stands for are left out. Larger units sort first (footprint size comes from the bounding box: a ranking
 * heuristic, not a survey).
 */
export function buildLabelFeatures(
  venue: Venue,
  textOf: (space: Space) => string | undefined,
  theme: WayfindTheme,
  locales: readonly string[],
): LabelFeature[] {
  const amenities = amenityFeatures(venue, theme, (name) => localize(name, locales));
  const covered = new Set(amenities.map((a) => a.properties.id));
  const units: LabelFeature[] = [];
  for (const space of venue.spaces) {
    const text = covered.has(space.id) ? undefined : textOf(space);
    if (!text) continue;
    const pole = poleOfInaccessibility(space.geometry);
    const area = pole.widthM * pole.heightM;
    const minZoom = labelMinZoom(Math.sqrt(area) * 1.15, text.length, pole.point[1], theme);
    const height = heightOf(space, theme.elevation) + theme.elevation.roofCap;
    units.push(pointFeature(pole.point, { id: space.id, levelId: space.levelId, kind: 'unit', text, icon: '', minZoom, sortKey: -area, height }));
  }
  return [...units, ...amenities];
}
