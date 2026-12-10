import { validateStyleMin } from '@maplibre/maplibre-gl-style-spec';
import { describe, expect, it } from 'vitest';
import { BASEMAP_ATTRIBUTION, BASEMAP_SOURCE_ID, basemapLayers, basemapMapOptions, basemapStyle, basemapTheme } from '../src/basemap/index.js';
import { buildCartographyLayers } from '../src/style/cartography.js';
import { darkTheme, lightTheme, validateTheme } from '../src/theme/index.js';

describe('basemap style', () => {
  it.each([{}, { tone: 'dark' as const }, { fade: { fromZoom: 17 }, opacity: 0.6 }])('is a valid style: %j', (options) => {
    expect(validateStyleMin(basemapStyle(options) as never)).toEqual([]);
  });

  it('carries the required attribution on its source and in the map options', () => {
    const { sources } = basemapLayers();
    expect((sources[BASEMAP_SOURCE_ID] as { attribution: string }).attribution).toBe(BASEMAP_ATTRIBUTION);
    for (const text of ['OpenFreeMap', '© OpenMapTiles', '© OpenStreetMap contributors']) expect(BASEMAP_ATTRIBUTION.replace(/&copy;/g, '©')).toContain(text);
    const map = basemapMapOptions({ tone: 'dark' });
    expect(map.attributionControl).toEqual({ compact: false, customAttribution: BASEMAP_ATTRIBUTION });
  });

  it('merges font faces and fades by zoom', () => {
    const style = basemapStyle({ fontUrl: '/f.woff2', fade: { fromZoom: 17, toZoom: 19 } });
    expect(style['font-faces']).toEqual({ 'Wayfind Sans': '/f.woff2' });
    const water = (style.layers as Array<{ id: string; paint: Record<string, unknown> }>).find((l) => l.id === 'wayfind-basemap-water');
    expect(water?.paint['fill-opacity']).toEqual(['interpolate', ['linear'], ['zoom'], 17, 1, 19, 0]);
    expect(basemapStyle({}).layers).not.toEqual(style.layers);
  });

  it('has no fade and no fonts by default, and uses no other source', () => {
    const style = basemapStyle();
    expect(style).not.toHaveProperty('font-faces');
    expect(Object.keys(style.sources as object)).toEqual([BASEMAP_SOURCE_ID]);
  });

  it('is replaced by a transparent cartography background, and nothing else changes', () => {
    for (const base of [lightTheme, darkTheme]) {
      const theme = basemapTheme(base);
      expect(validateTheme(theme)).toEqual([]);
      expect(theme.color.floor).toBe(base.color.floor);
      expect(base.color.background).not.toBe(theme.color.background);
      const background = buildCartographyLayers(theme, 'L1').find((l) => l.id === 'wf-background');
      expect(background?.['paint']).toEqual({ 'background-color': 'rgba(0, 0, 0, 0)' });
    }
  });
});
