import { describe, expect, it } from 'vitest';
import { buildLabelLayers } from '../src/labels/layers.js';
import { buildRouteLayers } from '../src/route/layers.js';
import { buildCartographyLayers } from '../src/style/cartography.js';
import { LOD_TOKENS, ROUTE_CHEVRON_MIN_ZOOM } from '../src/style/lod.js';
import { LAYER_BANDS, zoomRangeOf } from '../src/style/lod-layers.js';
import { darkTheme, lightTheme } from '../src/theme/index.js';

type Layer = { id: string; minzoom?: number; maxzoom?: number };
const range = (layer: Layer): { minzoom: number; maxzoom: number } => ({ minzoom: layer.minzoom ?? 0, maxzoom: layer.maxzoom ?? 24 });

describe('level of detail', () => {
  it('puts the three bands at zoom 17 and 18.5', () => {
    expect(LOD_TOKENS).toEqual({ rimMinZoom: 18.5, contactMinZoom: 17, blockMinZoom: 17 });
    expect(zoomRangeOf(['overview'])).toEqual({ minzoom: 0, maxzoom: 17 });
    expect(zoomRangeOf(['blocks'])).toEqual({ minzoom: 17, maxzoom: 18.5 });
    expect(zoomRangeOf(['detail'])).toEqual({ minzoom: 18.5, maxzoom: 24 });
    expect(zoomRangeOf(['blocks', 'detail'])).toEqual({ minzoom: 17, maxzoom: 24 });
  });

  it('both built-in themes read the bands from the same place', () => {
    expect(lightTheme.lod).toEqual(LOD_TOKENS);
    expect(darkTheme.lod).toEqual(LOD_TOKENS);
  });

  it('gives every cartography and label layer the zoom range its bands declare', () => {
    for (const theme of [lightTheme, darkTheme]) {
      const layers: Layer[] = [...buildCartographyLayers(theme, 'level-l1'), ...buildLabelLayers(theme, 'level-l1', [], 1)].filter((l) => l.id !== 'wf-label-blockers');
      expect(layers.length).toBeGreaterThan(10);
      for (const layer of layers) {
        const bands = LAYER_BANDS[layer.id];
        expect(bands, `${layer.id} has no declared band`).toBeDefined();
        expect(range(layer), layer.id).toEqual(zoomRangeOf(bands ?? []));
      }
    }
  });

  it('declares no band for a layer the package does not build', () => {
    const built = new Set([...buildCartographyLayers(lightTheme, 'level-l1'), ...buildLabelLayers(lightTheme, 'level-l1', [], 1)].map((l) => l.id));
    for (const id of Object.keys(LAYER_BANDS)) expect(built.has(id), id).toBe(true);
  });

  it('draws route layers at every zoom except the chevrons, which have their own threshold', () => {
    const look = { levelId: 'level-l1', activeSegment: 0, activeFraction: 0, showWalked: true, sheenAt: -1, showChevrons: true };
    const { under, over } = buildRouteLayers(lightTheme, look, { chevrons: true });
    const layers = [...under, ...over] as Layer[];
    for (const layer of layers) {
      const expected = layer.id === 'wf-route-chevrons' ? { minzoom: ROUTE_CHEVRON_MIN_ZOOM, maxzoom: 24 } : { minzoom: 0, maxzoom: 24 };
      expect(range(layer), layer.id).toEqual(expected);
    }
  });
});
