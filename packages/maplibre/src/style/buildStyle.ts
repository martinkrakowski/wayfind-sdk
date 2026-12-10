import type { Venue } from '@wayfind-sdk/core';
import { deriveRenderGeometry } from '../geometry/derive.js';
import type { WayfindTheme } from '../theme/types.js';
import { buildCartographyLayers, CARTOGRAPHY_SOURCE_IDS, cartographyLight } from './cartography.js';

type GeoJsonSource = { type: 'geojson'; promoteId: 'id'; data: { type: 'FeatureCollection'; features: unknown[] } };

const source = (features: unknown[]): GeoJsonSource => ({ type: 'geojson', promoteId: 'id', data: { type: 'FeatureCollection', features } });

/** One GeoJSON source per shape, holding every level; layers pick a level with a filter. */
export function buildCartographySources(venue: Venue, theme: Pick<WayfindTheme, 'elevation'>): Record<string, GeoJsonSource> {
  const levels = deriveRenderGeometry(venue, theme);
  return {
    [CARTOGRAPHY_SOURCE_IDS.floors]: source(levels.map((l) => l.floor)),
    [CARTOGRAPHY_SOURCE_IDS.units]: source(levels.flatMap((l) => l.units)),
    [CARTOGRAPHY_SOURCE_IDS.roofs]: source(levels.flatMap((l) => l.roofs)),
    [CARTOGRAPHY_SOURCE_IDS.focus]: source([]),
  };
}

/** A complete style object, for validation and for hosts that start from a style instead of attaching. */
export function buildStyle(venue: Venue, theme: WayfindTheme, levelId = venue.defaultLevelId): Record<string, unknown> {
  return {
    version: 8,
    sources: buildCartographySources(venue, theme),
    light: cartographyLight(theme),
    layers: buildCartographyLayers(theme, levelId),
  };
}
