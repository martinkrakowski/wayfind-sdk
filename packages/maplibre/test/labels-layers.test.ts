import { createPropertyExpression, v8, validateStyleMin } from '@maplibre/maplibre-gl-style-spec';
import { parseVenue } from '@wayfind-sdk/core';
import { greenfieldCommons } from '@wayfind-sdk/fixtures';
import { describe, expect, it } from 'vitest';
import { buildLabelLayers, fittedTextSize, LABEL_LAYER_IDS, labelFilters } from '../src/labels/layers.js';
import { buildLabelFeatures } from '../src/labels/prepare.js';
import { layerIds } from '../src/style/order.js';
import { createTheme, darkTheme, lightTheme } from '../src/theme/index.js';

const venue = parseVenue(greenfieldCommons);

function styleWith(theme: typeof lightTheme, pinned: string[] = []): never {
  const features = buildLabelFeatures(venue, (s) => (s.category === 'unit' ? s.id : undefined), theme, []);
  return {
    version: 8,
    glyphs: 'https://example.test/{fontstack}/{range}.pbf',
    sources: {
      'wf-labels': { type: 'geojson', promoteId: 'id', data: { type: 'FeatureCollection', features } },
      'wf-label-blockers': { type: 'geojson', data: { type: 'FeatureCollection', features: [] } },
    },
    layers: buildLabelLayers(theme, 'level-l1', pinned, 1),
  } as never;
}

describe('label layers', () => {
  it.each([lightTheme, darkTheme])('are a valid MapLibre style, in layerOrder() ($name)', (theme) => {
    expect(validateStyleMin(styleWith(theme, ['sp-pretzel-post']))).toEqual([]);
    const ids = buildLabelLayers(theme, 'level-l1', [], 1).map((l) => l.id);
    expect(ids).toEqual(Object.values(LABEL_LAYER_IDS));
    expect(ids.every((id) => layerIds().includes(id))).toBe(true);
  });

  it('stacks pinned above entrances above amenities above unit text, so placement favours them in that order', () => {
    const ids = layerIds();
    const at = (key: keyof typeof LABEL_LAYER_IDS) => ids.indexOf(LABEL_LAYER_IDS[key]);
    expect(at('unit')).toBeLessThan(at('amenity'));
    expect(at('amenity')).toBeLessThan(at('entrance'));
    expect(at('entrance')).toBeLessThan(at('pinned'));
    expect(at('pinned')).toBeLessThan(at('blockers'));
  });

  it('filters by level and splits pinned from plain unit labels', () => {
    const filters = labelFilters('level-l2', ['a', 'b']);
    for (const key of ['unit', 'amenity', 'entrance', 'pinned', 'blockers'] as const) expect(JSON.stringify(filters[key])).toContain('level-l2');
    expect(JSON.stringify(filters.unit)).toContain('"!"');
    expect(JSON.stringify(filters.pinned)).toContain('["a","b"]');
    expect(JSON.stringify(filters.pinned)).not.toContain('"!"');
  });

  describe('text size, evaluated as MapLibre evaluates it', () => {
    const sizeOf = (minZoom: number, zoom: number, scale = 1, always = false): number => {
      const parsed = createPropertyExpression(fittedTextSize(lightTheme, scale, always), 'text-size', v8.layout_symbol['text-size'] as never);
      if (parsed.result !== 'success') throw new Error('invalid expression');
      return parsed.value.evaluate({ zoom }, { type: 'Point', properties: { minZoom }, id: 1 } as never) as number;
    };

    it('is 0 below the unit\'s zoom and the theme size from the next band on, with no ramp from nothing', () => {
      expect(sizeOf(18.2, 17)).toBe(0);
      expect(sizeOf(18.2, 18)).toBe(0);
      expect(sizeOf(18.2, 18.4)).toBe(0);
      expect(sizeOf(18.2, 18.6)).toBeGreaterThanOrEqual(12);
      expect(sizeOf(18.2, 21)).toBeGreaterThanOrEqual(12);
    });

    it('shows a large unit earlier than a small one at the same zoom', () => {
      expect(sizeOf(16.5, 17.2)).toBeGreaterThanOrEqual(12);
      expect(sizeOf(19.75, 17.2)).toBe(0);
    });

    it('never asks for text below 12 CSS px, at any scale or zoom, pinned or not', () => {
      for (const scale of [0.5, 1, 2]) {
        for (let zoom = 16; zoom <= 23; zoom += 0.25) {
          expect(sizeOf(16, zoom, scale)).toBeGreaterThanOrEqual(12);
          expect(sizeOf(99, zoom, scale, true)).toBeGreaterThanOrEqual(12);
        }
      }
    });

    it('draws a pinned label at any zoom, whatever its unit size', () => {
      expect(sizeOf(99, 17, 1, true)).toBeGreaterThanOrEqual(12);
      expect(sizeOf(99, 17, 1)).toBe(0);
    });

    it('follows the theme stops, and the label scale, once visible', () => {
      expect(sizeOf(16, 22)).toBeCloseTo(16, 1);
      expect(sizeOf(16, 22, 2)).toBeCloseTo(32, 1);
    });
  });

  it('takes colours and fonts from the theme', () => {
    const custom = createTheme(lightTheme, { color: { label: { text: '#112233', halo: '#445566' } } });
    const text = JSON.stringify(buildLabelLayers(custom, 'level-l1', [], 1));
    expect(text).toContain('#112233');
    expect(text).toContain('#445566');
    expect(text).toContain(lightTheme.type.fontStack[0]);
  });
});
