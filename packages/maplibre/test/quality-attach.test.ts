// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { applyTierEffects } from '../src/quality/apply.js';
import { attachQuality } from '../src/quality/attach.js';
import { GOVERNOR_BUDGET_MS, GOVERNOR_WINDOW } from '../src/quality/governor.js';
import { qualityMapOptions } from '../src/quality/create.js';
import { watchContextLoss } from '../src/quality/context.js';
import { CARTOGRAPHY_LAYER_IDS } from '../src/style/cartography.js';
import { FakeMap } from '../src/testing/index.js';
import { lightTheme } from '../src/theme/index.js';
import { TIER_SETTINGS } from '../src/quality/tiers.js';

const { lod } = lightTheme;
const ids = CARTOGRAPHY_LAYER_IDS;
const ROUTE = ['wf-route-glow', 'wf-route-sheen'];

function mapWithLayers(extra: string[] = []): FakeMap {
  const map = new FakeMap();
  for (const id of [ids.roof, ids.roofLod, ids.drop, ids.contact, ...extra]) map.addLayer({ id });
  map.calls.length = 0;
  return map;
}
const visibility = (map: FakeMap, id: string): unknown => map.layers.get(id)?.layout?.visibility;

beforeEach(() => {
  // The device probe is pinned to a strong desktop, so `auto` starts on `high` whatever machine runs the tests.
  vi.stubGlobal('devicePixelRatio', 2);
  vi.stubGlobal('navigator', { hardwareConcurrency: 16, deviceMemory: 16 });
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('applyTierEffects', () => {
  it('switches rims, drop shadows and route effects, and keeps the contact shadow in every tier', () => {
    const map = mapWithLayers(ROUTE);
    applyTierEffects(map, TIER_SETTINGS.low, lod);
    expect(visibility(map, ids.roof)).toBe('none');
    expect(visibility(map, ids.drop)).toBe('none');
    expect(visibility(map, ids.contact)).toBeUndefined();
    expect(ROUTE.map((id) => visibility(map, id))).toEqual(['none', 'none']);
    // Rimless roofs take over the whole detail band.
    expect(map.layers.get(ids.roofLod)).toMatchObject({ minzoom: lod.blockMinZoom, maxzoom: 24 });
  });

  it('only takes effects away: a higher tier applied later brings nothing back', () => {
    const map = mapWithLayers(ROUTE);
    applyTierEffects(map, TIER_SETTINGS.balanced, lod);
    expect(visibility(map, ids.roof)).toBeUndefined();
    expect(ROUTE.map((id) => visibility(map, id))).toEqual([undefined, 'none']);
    applyTierEffects(map, TIER_SETTINGS.low, lod);
    applyTierEffects(map, TIER_SETTINGS.high, lod);
    expect(visibility(map, ids.roof)).toBe('none');
    expect(ROUTE.map((id) => visibility(map, id))).toEqual(['none', 'none']);
    expect(map.layers.get(ids.roofLod)).toMatchObject({ maxzoom: 24 });
  });

  it('skips layers that do not exist', () => {
    const map = new FakeMap();
    applyTierEffects(map, TIER_SETTINGS.low, lod);
    expect(map.calls.filter((c) => c.method === 'setLayoutProperty')).toEqual([]);
  });
});

describe('attachQuality', () => {
  it('applies a fixed tier at once: pixel ratio within the cap and its effects', () => {
    const map = mapWithLayers(ROUTE);
    const handle = attachQuality(map, 'balanced', { lod });
    expect(handle.tier).toBe('balanced');
    expect(map.calls.find((c) => c.method === 'setPixelRatio')?.args).toEqual([1.5]);
    expect(visibility(map, 'wf-route-sheen')).toBe('none');
    handle.dispose();
  });

  it('gives the route layers a tier\'s switches when they appear after the venue', () => {
    const map = mapWithLayers();
    attachQuality(map, 'low', { lod });
    map.addLayer({ id: 'wf-route-glow' });
    map.fire('styledata');
    expect(visibility(map, 'wf-route-glow')).toBe('none');
  });

  it('ignores camera moves for a fixed tier', () => {
    const map = mapWithLayers();
    attachQuality(map, 'high', { lod });
    expect(map.listeners.get('movestart')).toBeUndefined();
  });

  /** A manual clock: each `frame(ms)` moves it on and fires the map's `render` event. */
  function manualFrames(map: FakeMap): { frame(ms: number): void } {
    let now = 0;
    vi.stubGlobal('performance', { now: () => now });
    return {
      frame(ms) {
        now += ms;
        map.fire('render');
      },
    };
  }

  it('lets the governor lower an auto tier from frames sampled during a move', () => {
    const map = mapWithLayers();
    const frames = manualFrames(map);
    const changes: Array<{ tier: string; pixelRatio: number }> = [];
    const handle = attachQuality(map, 'auto', { lod, onChange: ({ tier, pixelRatio }) => changes.push({ tier, pixelRatio }) });
    expect(handle.tier).toBe('high');
    map.fire('movestart');
    for (let i = 0; i <= GOVERNOR_WINDOW; i++) frames.frame(GOVERNOR_BUDGET_MS + 8);
    map.fire('moveend');
    expect(map.listeners.get('render')?.size ?? 0).toBe(0);
    expect(changes).toEqual([{ tier: 'high', pixelRatio: 1.75 }]);
    expect(map.calls.filter((c) => c.method === 'setPixelRatio').map((c) => c.args[0])).toEqual([2, 1.75]);
    handle.dispose();
    expect(map.listenerCount()).toBe(0);
  });

  it('samples nothing while the map is idle', () => {
    const map = mapWithLayers();
    manualFrames(map);
    const onChange = vi.fn();
    attachQuality(map, 'auto', { lod, onChange });
    expect(map.listeners.get('render')).toBeUndefined();
    expect(onChange).not.toHaveBeenCalled();
  });
});

describe('qualityMapOptions', () => {
  it('turns MSAA off on low and starts at the tier\'s pixel ratio', () => {
    expect(qualityMapOptions('low')).toEqual({ maxPitch: 75, pixelRatio: 1, canvasContextAttributes: { antialias: false } });
    expect(qualityMapOptions('high')).toEqual({ maxPitch: 75, pixelRatio: 2, canvasContextAttributes: { antialias: true } });
    expect(qualityMapOptions('balanced').pixelRatio).toBe(1.5);
  });
});

describe('watchContextLoss', () => {
  function mapWithCanvas(): { map: FakeMap; canvas: HTMLCanvasElement } {
    const map = new FakeMap();
    const canvas = document.createElement('canvas');
    (map as unknown as { canvas: unknown }).canvas = canvas;
    return { map, canvas };
  }

  it('cancels the loss so the browser may restore, then repaints and reports on restore', () => {
    const { map, canvas } = mapWithCanvas();
    const restored = vi.fn();
    watchContextLoss(map, restored);
    const lost = new Event('webglcontextlost', { cancelable: true });
    canvas.dispatchEvent(lost);
    expect(lost.defaultPrevented).toBe(true);
    expect(restored).not.toHaveBeenCalled();
    canvas.dispatchEvent(new Event('webglcontextrestored'));
    expect(map.calls.filter((c) => c.method === 'triggerRepaint')).toHaveLength(1);
    expect(restored).toHaveBeenCalledTimes(1);
  });

  it('stops listening when asked, and tolerates a canvas without event support', () => {
    const { map, canvas } = mapWithCanvas();
    const restored = vi.fn();
    watchContextLoss(map, restored)();
    canvas.dispatchEvent(new Event('webglcontextrestored'));
    expect(restored).not.toHaveBeenCalled();
    expect(() => watchContextLoss(new FakeMap())()).not.toThrow();
  });
});
