import { validateStyleMin } from '@maplibre/maplibre-gl-style-spec';
import { parseVenue } from '@wayfind-sdk/core';
import { harbourMall } from '@wayfind-sdk/fixtures';
import { describe, expect, it } from 'vitest';
import { defaultTheme, resolveTheme } from '../src/theme.js';
import { BLANK_STYLE, buildVenueLayers, buildVenueSources, levelFilter, LAYER_IDS, SOURCE_IDS } from '../src/venue-layers.js';

const venue = parseVenue(harbourMall);

describe('layers', () => {
  it('sources contain every level and space with promoteId id', () => {
    const sources = buildVenueSources(venue) as Record<string, any>;
    const levels = sources[SOURCE_IDS.levels];
    const spaces = sources[SOURCE_IDS.spaces];
    expect(levels.promoteId).toBe('id');
    expect(spaces.promoteId).toBe('id');
    expect(levels.data.features.map((f: any) => f.properties.id)).toEqual(venue.levels.map((l) => l.id));
    expect(levels.data.features.every((f: any) => f.properties.levelId === f.properties.id)).toBe(true);
    expect(spaces.data.features).toHaveLength(venue.spaces.length);
    for (const f of spaces.data.features) {
      const space = venue.space(f.properties.id)!;
      expect(f.properties).toEqual({ id: space.id, levelId: space.levelId, category: space.category });
    }
  });

  it('built style passes MapLibre style-spec validation', () => {
    const style = { version: 8, sources: buildVenueSources(venue), layers: buildVenueLayers(defaultTheme, 'level-1') };
    expect(validateStyleMin(style as never)).toEqual([]);
    expect(validateStyleMin(BLANK_STYLE as never)).toEqual([]);
  });

  it('every layer filters on the given level', () => {
    const layers = buildVenueLayers(defaultTheme, 'level-2') as Array<{ id: string; filter: unknown }>;
    expect(layers.map((l) => l.id)).toEqual(Object.values(LAYER_IDS));
    for (const layer of layers) expect(layer.filter).toEqual(levelFilter('level-2'));
    expect(levelFilter('x')).toEqual(['==', ['get', 'levelId'], 'x']);
  });

  it('resolveTheme merges category colours', () => {
    const theme = resolveTheme({ routeColor: '#000000', spaceFill: { unit: '#111111' } as never });
    expect(theme.routeColor).toBe('#000000');
    expect(theme.spaceFill.unit).toBe('#111111');
    expect(theme.spaceFill.restroom).toBe(defaultTheme.spaceFill.restroom);
  });
});
