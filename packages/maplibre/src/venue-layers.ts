import type { LevelId, SpaceCategory, Venue } from '@wayfind-sdk/core';
import type { VenueTheme } from './types.js';

export const SOURCE_IDS = { levels: 'wayfind-levels', spaces: 'wayfind-spaces' } as const;
export const LAYER_IDS = {
  levelFill: 'wayfind-level-fill',
  spaceFill: 'wayfind-space-fill',
  spaceOutline: 'wayfind-space-outline',
} as const;

export const BLANK_STYLE: unknown = {
  version: 8,
  sources: {},
  layers: [{ id: 'background', type: 'background', paint: { 'background-color': '#ffffff' } }],
};

export function levelFilter(levelId: LevelId): unknown {
  return ['==', ['get', 'levelId'], levelId];
}

export function buildVenueSources(venue: Venue): Record<string, unknown> {
  const levels = venue.levels.map((level) => ({
    type: 'Feature',
    geometry: level.geometry,
    properties: { id: level.id, levelId: level.id, ordinal: level.ordinal },
  }));
  const spaces = venue.spaces.map((space) => ({
    type: 'Feature',
    geometry: space.geometry,
    properties: { id: space.id, levelId: space.levelId, category: space.category },
  }));
  return {
    [SOURCE_IDS.levels]: {
      type: 'geojson',
      promoteId: 'id',
      data: { type: 'FeatureCollection', features: levels },
    },
    [SOURCE_IDS.spaces]: {
      type: 'geojson',
      promoteId: 'id',
      data: { type: 'FeatureCollection', features: spaces },
    },
  };
}

function categoryColors(theme: VenueTheme): unknown[] {
  const out: unknown[] = [];
  for (const [category, color] of Object.entries(theme.spaceFill) as Array<[SpaceCategory, string]>) {
    out.push(category, color);
  }
  return out;
}

/** Precedence: selected, hover, per-space colour, category colour. */
function spaceFillColor(theme: VenueTheme): unknown {
  return [
    'case',
    ['boolean', ['feature-state', 'selected'], false],
    theme.selectedFill,
    ['boolean', ['feature-state', 'hover'], false],
    theme.hoverFill,
    ['!=', ['typeof', ['feature-state', 'color']], 'null'],
    ['to-color', ['feature-state', 'color']],
    ['match', ['get', 'category'], ...categoryColors(theme), theme.spaceFill.other],
  ];
}

export function buildVenueLayers(theme: VenueTheme, levelId: LevelId): unknown[] {
  const filter = levelFilter(levelId);
  return [
    {
      id: LAYER_IDS.levelFill,
      type: 'fill',
      source: SOURCE_IDS.levels,
      filter,
      paint: { 'fill-color': theme.levelFill },
    },
    {
      id: LAYER_IDS.spaceFill,
      type: 'fill',
      source: SOURCE_IDS.spaces,
      filter,
      paint: { 'fill-color': spaceFillColor(theme) },
    },
    {
      id: LAYER_IDS.spaceOutline,
      type: 'line',
      source: SOURCE_IDS.spaces,
      filter,
      paint: { 'line-color': theme.spaceOutline, 'line-width': 1 },
    },
  ];
}
