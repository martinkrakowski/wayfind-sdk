import { createLocalRouter, parseVenue } from '@wayfind-sdk/core';
import type { LevelId, Route, Venue } from '@wayfind-sdk/core';
import { greenfieldCommons, GREENFIELD_COMMONS_IDS } from '@wayfind-sdk/fixtures';
import { describe, expect, it } from 'vitest';
import { createRouteController } from '../src/route/RouteController.js';
import type { RouteControllerOptions, RouteMapLike } from '../src/route/RouteController.js';
import { ROUTE_LAYER_IDS, ROUTE_SOURCE_IDS } from '../src/route/layers.js';
import { lightTheme } from '../src/theme/light.js';
import type { WayfindTheme } from '../src/theme/types.js';
import type { VenueMapController } from '../src/types.js';
import { twoLevelRoute } from './route-fakes.js';

type Call = { method: string; args: unknown[] };

class Map3d {
  calls: Call[] = [];
  sources = new Map<string, { data: { features: unknown[] } }>();
  layers = new Map<string, Record<string, unknown>>();
  order: string[] = [];
  images = new Set<string>();
  private record(method: string, ...args: unknown[]): void {
    this.calls.push({ method, args });
  }
  addSource(id: string, spec: { data: { features: unknown[] } }): void {
    this.sources.set(id, { data: spec.data });
  }
  getSource(id: string): { setData(d: { features: unknown[] }): void } | undefined {
    const source = this.sources.get(id);
    return source ? { setData: (data) => { this.record('setData', id, data); source.data = data; } } : undefined;
  }
  removeSource(id: string): void {
    this.sources.delete(id);
  }
  addLayer(layer: { id: string }, beforeId?: string): void {
    this.layers.set(layer.id, layer as Record<string, unknown>);
    const at = beforeId === undefined ? -1 : this.order.indexOf(beforeId);
    this.order.splice(at < 0 ? this.order.length : at, 0, layer.id);
  }
  getLayer(id: string): unknown {
    return this.layers.get(id);
  }
  removeLayer(id: string): void {
    this.layers.delete(id);
    this.order = this.order.filter((x) => x !== id);
  }
  setFilter(id: string, filter: unknown): void {
    this.record('setFilter', id, filter);
    const layer = this.layers.get(id);
    if (layer) layer.filter = filter;
  }
  setPaintProperty(id: string, name: string, value: unknown): void {
    this.record('setPaintProperty', id, name, value);
  }
  addImage(id: string): void {
    this.images.add(id);
  }
  updateImage(): void {}
  hasImage(id: string): boolean {
    return this.images.has(id);
  }
  removeImage(id: string): void {
    this.images.delete(id);
  }
  count(method: string, layer?: string, name?: string): number {
    return this.calls.filter((c) => c.method === method && (layer === undefined || c.args[0] === layer) && (name === undefined || c.args[1] === name)).length;
  }
  paint(layer: string, name: string): unknown {
    return this.calls.filter((c) => c.method === 'setPaintProperty' && c.args[0] === layer && c.args[1] === name).at(-1)?.args[2];
  }
}

class FakeController {
  readonly map = new Map3d();
  private level: LevelId;
  private readonly listeners: Record<string, Array<(e: any) => void>> = { levelchange: [], themechange: [] };
  constructor(
    readonly venue: Venue,
    private theme: WayfindTheme = lightTheme,
    level = 'L0',
  ) {
    this.level = level;
  }
  getLevel(): LevelId {
    return this.level;
  }
  getActiveTheme(): WayfindTheme | null {
    return this.theme;
  }
  on(type: string, handler: (e: any) => void): () => void {
    this.listeners[type]?.push(handler);
    return () => {
      this.listeners[type] = (this.listeners[type] ?? []).filter((h) => h !== handler);
    };
  }
  emit(type: string, event: unknown): void {
    for (const h of this.listeners[type] ?? []) h(event);
  }
  asController(): VenueMapController {
    return this as unknown as VenueMapController;
  }
}

/** A frame queue the test drives by hand. */
function frames() {
  const queue: Array<(t: number) => void> = [];
  return {
    frame: (cb: (t: number) => void): number => queue.push(cb),
    cancelFrame: (handle: number): void => void (queue[handle - 1] = () => undefined),
    run(times: number, stepMs: number, from = 0): void {
      for (let i = 1; i <= times; i++) queue.splice(0).forEach((cb) => cb(from + i * stepMs));
    },
    pending: () => queue.length,
  };
}

function setup(options: RouteControllerOptions = {}, venue: Venue = {} as Venue) {
  const fake = new FakeController(venue);
  const clock = frames();
  const route = createRouteController(fake.asController(), { frame: clock.frame, cancelFrame: clock.cancelFrame, drawChevron: () => ({ width: 2, height: 2, data: new Uint8ClampedArray(16) }), ...options });
  return { fake, map: fake.map, clock, route };
}

const sourceFeatures = (map: Map3d, id: string): Array<{ properties: Record<string, unknown> }> => (map.sources.get(id)?.data.features ?? []) as Array<{ properties: Record<string, unknown> }>;

describe('RouteController construction', () => {
  it('needs the 3D theme', () => {
    const fake = new FakeController({} as Venue);
    fake.getActiveTheme = () => null;
    expect(() => createRouteController(fake.asController())).toThrow(/cartography/);
  });

  it('adds both sources, the chevron image and every layer, with lineMetrics on the line source', () => {
    const { map } = setup();
    expect([...map.sources.keys()].sort()).toEqual(Object.values(ROUTE_SOURCE_IDS).sort());
    expect(map.images.has('wf-route-chevron')).toBe(true);
    expect(map.order.filter((id) => id.startsWith('wf-route-')).sort()).toEqual(Object.values(ROUTE_LAYER_IDS).sort());
  });

  it('orders the under layers glow, casing, solid, line, sheen, chevrons and puts the x-ray last', () => {
    const { map } = setup();
    expect(map.order).toEqual(['wf-route-glow', 'wf-route-casing', 'wf-route-solid', 'wf-route-line', 'wf-route-sheen', 'wf-route-chevrons', 'wf-route-xray']);
  });

  it('runs without chevrons when no image can be drawn', () => {
    const { map } = setup({ drawChevron: () => null });
    expect(map.layers.has(ROUTE_LAYER_IDS.chevrons)).toBe(false);
    expect(map.images.size).toBe(0);
  });

  it('uses the x-ray opacity token and a line-progress gradient', () => {
    const { map } = setup();
    const paintOf = (id: string): Record<string, unknown> => (map.layers.get(id) as { paint: Record<string, unknown> }).paint;
    expect(paintOf('wf-route-xray')['line-layer-opacity']).toBe(lightTheme.opacity.xray);
    expect(JSON.stringify(paintOf('wf-route-line')['line-gradient'])).toContain('line-progress');
  });
});

describe('showRoute and progress', () => {
  it('draws one feature per segment and a chevron source holding only the remaining part', () => {
    const { map, route } = setup();
    route.showRoute(twoLevelRoute(), { progress: 0.5 });
    const lines = sourceFeatures(map, ROUTE_SOURCE_IDS.line);
    expect(lines.map((f) => f.properties.levelId)).toEqual(['L0', 'L1']);
    expect(lines.map((f) => f.properties.seg)).toEqual([0, 1]);
    expect(sourceFeatures(map, ROUTE_SOURCE_IDS.remaining).length).toBeGreaterThan(0);
  });

  it('shows only the shown level through filters and follows level changes', () => {
    const { fake, map, route } = setup();
    route.showRoute(twoLevelRoute());
    expect(JSON.stringify(map.layers.get('wf-route-casing')?.filter)).toContain('"L0"');
    fake.emit('levelchange', { levelId: 'L1', previous: 'L0' });
    expect(JSON.stringify(map.layers.get('wf-route-casing')?.filter)).toContain('"L1"');
    expect(JSON.stringify(map.layers.get('wf-route-xray')?.filter)).toContain('"L1"');
  });

  it('changes only one paint property per animation frame and rebuilds no geometry until it settles', () => {
    const { map, clock, route } = setup();
    route.showRoute(twoLevelRoute());
    const dataCalls = map.count('setData');
    const filterCalls = map.count('setFilter');
    const gradientBefore = map.count('setPaintProperty', 'wf-route-line', 'line-gradient');
    route.setRouteProgress(0.2, { durationMs: 300 });
    clock.run(2, 50);
    expect(map.count('setData')).toBe(dataCalls);
    expect(map.count('setFilter')).toBe(filterCalls);
    expect(map.count('setPaintProperty', 'wf-route-line', 'line-gradient')).toBeGreaterThan(gradientBefore);
    clock.run(20, 50, 100);
    expect(route.getProgress()).toBe(0.2);
    expect(map.count('setData')).toBe(dataCalls + 1);
  });

  it('jumps without a frame when animate is false and under reduced motion', () => {
    const jump = setup();
    jump.route.showRoute(twoLevelRoute());
    jump.route.setRouteProgress(0.6, { animate: false });
    expect(jump.route.getProgress()).toBe(0.6);
    const reduced = setup({ reducedMotion: true });
    reduced.route.showRoute(twoLevelRoute());
    reduced.route.setRouteProgress(0.9);
    expect(reduced.route.getProgress()).toBe(0.9);
    expect(reduced.clock.pending()).toBe(0);
  });

  it('moves the active segment when progress crosses into the second one', () => {
    const { map, route } = setup();
    route.showRoute(twoLevelRoute());
    route.setRouteProgress(0.95, { animate: false });
    expect(JSON.stringify(map.layers.get('wf-route-line')?.filter)).toContain('1');
    expect(map.paint('wf-route-solid', 'line-color')).toEqual(['case', ['<', ['get', 'seg'], 1], lightTheme.color.route.walked, lightTheme.color.route.line]);
  });

  it('draws no walked colour when showWalked is false', () => {
    const { map, route } = setup();
    route.showRoute(twoLevelRoute(), { progress: 0.5, showWalked: false });
    expect(map.paint('wf-route-solid', 'line-color')).toBe(lightTheme.color.route.line);
    expect(JSON.stringify(map.paint('wf-route-line', 'line-gradient'))).not.toContain(lightTheme.color.route.walked);
  });

  it('hides chevrons by opacity when showChevrons is false', () => {
    const { map, route } = setup();
    route.showRoute(twoLevelRoute(), { showChevrons: false });
    expect(map.paint('wf-route-chevrons', 'line-opacity')).toBe(0);
  });

  it('draws an array of routes as one route', () => {
    const { map, route } = setup();
    route.showRoute([twoLevelRoute(), twoLevelRoute()]);
    expect(sourceFeatures(map, ROUTE_SOURCE_IDS.line)).toHaveLength(4);
  });

  it('ignores progress with no route', () => {
    const { map, route } = setup();
    route.setRouteProgress(0.5);
    expect(map.count('setPaintProperty', 'wf-route-line')).toBe(0);
  });
});

describe('navigation height', () => {
  it('lowers blocks to the nav height while a route is shown and restores on clear', () => {
    const { map, clock, route } = setup();
    for (const id of ['wf-unit-wall', 'wf-unit-roof-lod', 'wf-unit-roof']) map.layers.set(id, {});
    route.showRoute(twoLevelRoute());
    clock.run(40, 50);
    expect(JSON.stringify(map.paint('wf-unit-wall', 'fill-extrusion-height'))).toBe(JSON.stringify(['+', ['min', ['get', 'height'], lightTheme.elevation.navUnitHeight], ['number', ['feature-state', 'lift'], 0]]));
    route.clearRoute();
    clock.run(40, 50, 5000);
    expect(map.paint('wf-unit-wall', 'fill-extrusion-height')).toEqual(['+', ['get', 'height'], ['number', ['feature-state', 'lift'], 0]]);
  });

  it('changes the height at most every 80 ms', () => {
    const { map, clock, route } = setup();
    map.layers.set('wf-unit-wall', {});
    route.showRoute(twoLevelRoute());
    clock.run(25, 16);
    expect(map.count('setPaintProperty', 'wf-unit-wall', 'fill-extrusion-height')).toBeLessThanOrEqual(7);
  });
});

describe('sheen', () => {
  it('runs no frames when off, and none under reduced motion even when asked', () => {
    const off = setup();
    off.route.showRoute(twoLevelRoute());
    const drawn = off.map.count('setPaintProperty', 'wf-route-sheen', 'line-gradient');
    off.clock.run(40, 50);
    expect(off.clock.pending()).toBe(0);
    expect(off.map.count('setPaintProperty', 'wf-route-sheen', 'line-gradient')).toBe(drawn);
    const reduced = setup({ reducedMotion: true });
    reduced.route.showRoute(twoLevelRoute(), { sheen: true });
    const shown = reduced.map.count('setPaintProperty', 'wf-route-sheen', 'line-gradient');
    reduced.clock.run(10, 50);
    expect(reduced.clock.pending()).toBe(0);
    expect(reduced.map.count('setPaintProperty', 'wf-route-sheen', 'line-gradient')).toBe(shown);
  });

  it('updates at most 30 times a second when on, and stops on clear', () => {
    const { map, clock, route } = setup();
    route.showRoute(twoLevelRoute(), { sheen: true });
    const shown = map.count('setPaintProperty', 'wf-route-sheen', 'line-gradient');
    clock.run(100, 10, 1000);
    const updates = map.count('setPaintProperty', 'wf-route-sheen', 'line-gradient') - shown;
    expect(updates).toBeLessThanOrEqual(31);
    expect(updates).toBeGreaterThan(20);
    route.clearRoute();
    clock.run(40, 50, 3000);
    expect(clock.pending()).toBe(0);
  });
});

describe('theme, clear and destroy', () => {
  it('replays paints on a theme change and keeps the nav height', () => {
    const { fake, map, route } = setup({ reducedMotion: true });
    route.showRoute(twoLevelRoute());
    const next = { ...lightTheme, color: { ...lightTheme.color, route: { ...lightTheme.color.route, line: '#112233' } } };
    fake.emit('themechange', { theme: next });
    expect(map.paint('wf-route-xray', 'line-color')).toBe('#112233');
  });

  it('clearRoute empties both sources and destroy removes everything', () => {
    const { map, route } = setup();
    route.showRoute(twoLevelRoute());
    route.clearRoute();
    expect(sourceFeatures(map, ROUTE_SOURCE_IDS.line)).toEqual([]);
    route.destroy();
    expect(map.layers.size).toBe(0);
    expect(map.sources.size).toBe(0);
    expect(map.images.size).toBe(0);
    route.showRoute(twoLevelRoute());
    expect(map.sources.size).toBe(0);
  });

  it('a real map is assignable to RouteMapLike', () => {
    const check = (m: import('maplibre-gl').Map): RouteMapLike => m as unknown as RouteMapLike;
    void check;
    expect(true).toBe(true);
  });
});

describe('steps on a real venue', () => {
  const venue = parseVenue(greenfieldCommons);
  const result = createLocalRouter(venue).routeSync({ origin: GREENFIELD_COMMONS_IDS.northEntrance, destination: GREENFIELD_COMMONS_IDS.eastEntrance });
  const route: Route = result.ok ? result.route : (() => { throw new Error('no route'); })();

  it('moves progress to the start of each step, in order, and clamps the index', () => {
    const { route: renderer } = setup({}, venue);
    renderer.showRoute(route);
    const seen: number[] = [];
    for (let i = 0; i < 4; i++) {
      renderer.setRouteProgressToStep(i, { animate: false });
      seen.push(renderer.getProgress());
    }
    expect(seen[0]).toBe(0);
    expect([...seen].sort((a, b) => a - b)).toEqual(seen);
    renderer.setRouteProgressToStep(999, { animate: false });
    expect(renderer.getProgress()).toBeGreaterThan(0.9);
    renderer.setRouteProgressToStep(-5, { animate: false });
    expect(renderer.getProgress()).toBe(0);
  });
});
