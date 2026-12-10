import type { LevelId, Venue } from '@wayfind-sdk/core';
import { buildCartographySources } from './style/buildStyle.js';
import {
  buildCartographyLayers,
  CARTOGRAPHY_HIT_LAYERS,
  CARTOGRAPHY_LAYER_IDS,
  CARTOGRAPHY_SOURCE_IDS,
  cartographyLight,
  paintByLayerId,
} from './style/cartography.js';
import { darkTheme } from './theme/dark.js';
import { lightTheme } from './theme/light.js';
import type { WayfindTheme } from './theme/types.js';
import type { MapLike, VenueTheme } from './types.js';
import { buildVenueLayers, buildVenueSources, LAYER_IDS, SOURCE_IDS } from './venue-layers.js';

type LayerSpec = { id: string; filter?: unknown };

/** How a controller draws a venue: which sources and layers it owns, and where feature state lives. */
export interface Presentation {
  readonly sourceIds: readonly string[];
  readonly layerIds: readonly string[];
  /** Layers `queryRenderedFeatures` should hit, top first. */
  readonly hitLayers: readonly string[];
  /** Sources that carry feature state for a space id. */
  readonly stateSources: readonly string[];
  sources(venue: Venue): Record<string, unknown>;
  layers(levelId: LevelId): LayerSpec[];
}

export function flatPresentation(theme: VenueTheme): Presentation {
  return {
    sourceIds: Object.values(SOURCE_IDS),
    layerIds: Object.values(LAYER_IDS),
    hitLayers: [LAYER_IDS.spaceFill],
    stateSources: [SOURCE_IDS.spaces],
    sources: buildVenueSources,
    layers: (levelId) => buildVenueLayers(theme, levelId) as LayerSpec[],
  };
}

export function cartographyPresentation(getTheme: () => WayfindTheme): Presentation {
  return {
    sourceIds: Object.values(CARTOGRAPHY_SOURCE_IDS),
    layerIds: Object.values(CARTOGRAPHY_LAYER_IDS),
    hitLayers: CARTOGRAPHY_HIT_LAYERS,
    stateSources: [CARTOGRAPHY_SOURCE_IDS.units, CARTOGRAPHY_SOURCE_IDS.roofs],
    sources: (venue) => buildCartographySources(venue, getTheme()),
    layers: (levelId) => buildCartographyLayers(getTheme(), levelId),
  };
}

/** The flat colours the route overlay and markers read, taken from a 3D theme. */
export function venueThemeOf(theme: WayfindTheme): VenueTheme {
  const stop = theme.route.widthStops.find(([zoom]) => zoom >= 20) ?? theme.route.widthStops.at(-1);
  return {
    levelFill: theme.color.floor,
    spaceFill: { ...theme.color.unit.byCategory },
    spaceOutline: theme.color.floorEdge,
    selectedFill: theme.color.unit.selected,
    hoverFill: theme.color.unit.hover,
    routeColor: theme.color.route.line,
    routeCasingColor: theme.color.route.casing,
    routeWalkedColor: theme.color.route.walked,
    routeWidthPx: stop?.[1] ?? 6,
  };
}

/** Push a theme into a live map: paint properties and the root light, with no style reload. */
export function applyThemeToMap(map: MapLike, theme: WayfindTheme): void {
  for (const [layerId, paint] of paintByLayerId(theme)) {
    if (!map.getLayer(layerId)) continue;
    for (const [name, value] of Object.entries(paint)) map.setPaintProperty(layerId, name, value);
  }
  map.setLight(cartographyLight(theme));
}

/** Map constructor options the 3D cartography needs: MSAA for clean edges and a pitch limit that allows walking views. */
export function cartographyMapOptions(): { maxPitch: number; canvasContextAttributes: { antialias: boolean } } {
  return { maxPitch: 75, canvasContextAttributes: { antialias: true } };
}

export { darkTheme, lightTheme };
