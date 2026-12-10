import { describe, expect, it } from 'vitest';
import { createRouteOverlay, ROUTE_LAYER_IDS, ROUTE_SOURCE_ID } from '../src/route-overlay.js';
import { RouteFakeController, twoLevelRoute } from './route-fakes.js';

function setup(options?: Parameters<typeof createRouteOverlay>[1]) {
  const controller = new RouteFakeController();
  const overlay = createRouteOverlay(controller.asController(), options);
  return { controller, overlay, map: controller.map };
}

const dataOf = (map: { getSource(id: string): { data: unknown } | undefined }) =>
  map.getSource(ROUTE_SOURCE_ID)?.data as { features: Array<{ properties: Record<string, unknown> }> };

describe('overlay', () => {
  it('adds one source and four layers', () => {
    const { map } = setup();
    expect(map.sources.size).toBe(1);
    expect([...map.layers.keys()]).toEqual([
      ROUTE_LAYER_IDS.casing,
      ROUTE_LAYER_IDS.line,
      ROUTE_LAYER_IDS.walked,
      ROUTE_LAYER_IDS.points,
    ]);
    expect(map.layers.get(ROUTE_LAYER_IDS.line)?.layout).toEqual({ 'line-cap': 'round', 'line-join': 'round' });
  });

  it('layers follow levelchange', () => {
    const { controller, map } = setup();
    expect(JSON.stringify(map.layers.get(ROUTE_LAYER_IDS.line)?.filter)).toContain('"L0"');
    controller.setLevel('L1');
    for (const id of Object.values(ROUTE_LAYER_IDS)) {
      const filter = JSON.stringify(map.layers.get(id)?.filter);
      expect(filter).toContain('"L1"');
      expect(filter).not.toContain('"L0"');
    }
  });

  it('setRoute(null) empties the source and keeps layers', () => {
    const { overlay, map } = setup();
    overlay.setRoute(twoLevelRoute());
    expect(dataOf(map).features.length).toBeGreaterThan(0);
    overlay.setRoute(null);
    expect(dataOf(map).features).toEqual([]);
    expect(map.layers.size).toBe(4);
  });

  it('setRoute resets progress', () => {
    const { overlay, map } = setup();
    overlay.setRoute(twoLevelRoute());
    overlay.setProgress(30);
    expect(dataOf(map).features.some((f) => f.properties.state === 'walked')).toBe(true);
    overlay.setRoute(twoLevelRoute());
    expect(dataOf(map).features.some((f) => f.properties.state === 'walked')).toBe(false);
  });

  it('showTransfers and showDestination default to true and can be switched off', () => {
    const on = setup();
    expect(JSON.stringify(on.map.layers.get(ROUTE_LAYER_IDS.points)?.filter)).toContain('"transfer","destination"');
    const off = setup({ showTransfers: false, showDestination: false });
    expect(JSON.stringify(off.map.layers.get(ROUTE_LAYER_IDS.points)?.filter)).toContain('["literal",[]]');
  });

  it('destroy is idempotent', () => {
    const { controller, overlay, map } = setup();
    overlay.destroy();
    expect(map.layers.size).toBe(0);
    expect(map.sources.size).toBe(0);
    expect(controller.levelListeners.size).toBe(0);
    expect(() => overlay.destroy()).not.toThrow();
    overlay.setRoute(twoLevelRoute());
    expect(map.sources.size).toBe(0);
  });
});
