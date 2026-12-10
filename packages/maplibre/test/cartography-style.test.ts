import { validateStyleMin } from '@maplibre/maplibre-gl-style-spec';
import { parseVenue } from '@wayfind-sdk/core';
import { greenfieldCommons } from '@wayfind-sdk/fixtures';
import { describe, expect, it } from 'vitest';
import { buildStyle } from '../src/style/buildStyle.js';
import { buildCartographyLayers, CARTOGRAPHY_LAYER_IDS } from '../src/style/cartography.js';
import { layerAboveSlot, layerIds, layerOrder, sortLayers } from '../src/style/order.js';
import { darkTheme, lightTheme, createTheme } from '../src/theme/index.js';

const venue = parseVenue(greenfieldCommons);

describe('layerOrder', () => {
  it('lists the stack bottom to top with reserved slots', () => {
    expect(layerOrder()).toEqual([
      'wf-background', 'wf-floor', 'wf-floor-edge', 'wf-unit-flat', 'wf-unit-contact', 'wf-unit-drop', 'wf-unit-footprint',
      'slot:route-under', 'wf-unit-wall', 'wf-unit-roof-lod', 'wf-unit-roof', 'wf-unit-focus',
      'slot:route-over', 'slot:connectors',
      'wf-label-unit', 'wf-label-amenity', 'wf-label-entrance', 'wf-label-pinned', 'wf-label-blockers',
    ]);
    expect(layerIds().every((id) => id.startsWith('wf-'))).toBe(true);
    expect(layerAboveSlot('slot:route-under')).toBe('wf-unit-wall');
    expect(layerAboveSlot('slot:connectors')).toBe('wf-label-unit');
    expect(layerAboveSlot('slot:route-over')).toBe('wf-label-unit');
  });

  it('refuses a layer that has no place in the order', () => {
    expect(() => sortLayers([{ id: 'stray' }])).toThrow(/not in layerOrder/);
  });
});

describe('buildStyle', () => {
  it.each([lightTheme, darkTheme])('is a valid MapLibre style with the documented layer ids in order ($name)', (theme) => {
    const style = buildStyle(venue, theme) as { layers: Array<{ id: string }> };
    expect(validateStyleMin(style as never)).toEqual([]);
    const cartographyIds: string[] = Object.values(CARTOGRAPHY_LAYER_IDS);
    expect(style.layers.map((l) => l.id)).toEqual(layerIds().filter((id) => cartographyIds.includes(id)));
    expect(style.layers.map((l) => l.id)).toEqual(cartographyIds.sort((a, b) => layerIds().indexOf(a) - layerIds().indexOf(b)));
  });

  it('stays well under the 60-layer budget', () => {
    expect(layerIds().length).toBeLessThanOrEqual(60);
  });

  it('every layer except the background filters to one level', () => {
    const layers = buildCartographyLayers(lightTheme, 'level-l2') as Array<{ id: string; filter?: unknown[] }>;
    for (const layer of layers) {
      if (layer.id === 'wf-background') continue;
      expect(JSON.stringify(layer.filter)).toContain('level-l2');
    }
  });

  it('takes every colour from the theme: a recoloured token reaches the paint', () => {
    const custom = createTheme(lightTheme, { color: { floor: '#123456', unit: { byCategory: { unit: '#abcdef' } } } });
    const text = JSON.stringify(buildCartographyLayers(custom, 'level-l1'));
    expect(text).toContain('#123456');
    expect(text.toLowerCase()).not.toContain('#f6f7f9');
    // The roof carries the compensated token, the flat fill the raw one.
    expect(text).toContain('#abcdef');
  });
});
