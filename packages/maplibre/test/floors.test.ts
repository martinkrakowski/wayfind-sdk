// @vitest-environment jsdom
import { createLocalRouter, parseVenue } from '@wayfind-sdk/core';
import type { Route } from '@wayfind-sdk/core';
import { greenfieldCommons } from '@wayfind-sdk/fixtures';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { attachVenue } from '../src/controller.js';
import { createFloorController } from '../src/floors/FloorController.js';
import type { FloorControllerOptions } from '../src/floors/FloorController.js';
import { groupLayerId } from '../src/floors/layerGroups.js';
import type { RouteController } from '../src/route/RouteController.js';
import { FakeMap, FakeMarker } from '../src/testing/index.js';
import type { VenueMapController } from '../src/types.js';
import { lightTheme } from '../src/theme/index.js';

const venue = parseVenue(greenfieldCommons);
const P1 = 'level-p1';
const L1 = 'level-l1';
const L2 = 'level-l2';
const { floorSpacing } = lightTheme.elevation;

/** A map whose sources can be read back and whose camera calls are recorded. */
class FloorFakeMap extends FakeMap {
  readonly data = new Map<string, unknown>();
  readonly camera: unknown[][] = [];
  override getSource(id: string): { setData(data: unknown): void } | undefined {
    return super.getSource(id) ? { setData: (data) => void this.data.set(id, data) } : undefined;
  }
  setCenterElevation(value: number): void {
    this.camera.push(['elevation', value]);
  }
  setCenterClampedToGround(value: boolean): void {
    this.camera.push(['clamped', value]);
  }
  paint(layerId: string, name: string): unknown {
    return (this.layers.get(layerId)?.paint as Record<string, unknown> | undefined)?.[name];
  }
}

/** Frames run by hand, so a test decides how much time passes. */
function manualFrames() {
  let now = 0;
  let queue: Array<(time: number) => void> = [];
  return {
    request: (callback: (time: number) => void): number => queue.push(callback),
    tick(ms: number): void {
      now += ms;
      const due = queue;
      queue = [];
      for (const callback of due) callback(now);
    },
    pending: () => queue.length,
  };
}

let map: FloorFakeMap;
let controller: VenueMapController;
let frames: ReturnType<typeof manualFrames>;

function setup(options: FloorControllerOptions = {}, level = L1) {
  map = new FloorFakeMap();
  frames = manualFrames();
  controller = attachVenue(map, venue, { Marker: FakeMarker, cartography: { theme: 'light' }, initialLevelId: level });
  return createFloorController(controller, { motion: 'full', requestFrame: frames.request, ...options });
}
const wall = (levelId: string) => groupLayerId('wf-unit-wall', levelId);
const opacityOf = (levelId: string): number => map.paint(wall(levelId), 'fill-extrusion-opacity') as number;
const translateOf = (levelId: string) => map.paint(wall(levelId), 'fill-extrusion-translate') as [number, number];
const callsOf = (method: string) => map.calls.filter((c) => c.method === method);

beforeEach(() => {
  FakeMarker.reset();
});

describe('layer groups', () => {
  it('adds a copy of the cartography for every level and hides the single-level layers', () => {
    setup();
    for (const level of [P1, L1, L2]) {
      for (const base of ['wf-floor', 'wf-unit-flat', 'wf-unit-wall', 'wf-unit-roof', 'wf-ghost-floor', 'wf-floor-slab']) {
        expect(map.getLayer(groupLayerId(base, level)), `${base} on ${level}`).toBeDefined();
      }
    }
    expect(callsOf('setLayoutProperty').some((c) => c.args[0] === 'wf-unit-wall' && c.args[1] === 'visibility' && c.args[2] === 'none')).toBe(true);
  });

  it('puts each copy right after its single-level layer, so the route slot stays between flat fills and blocks', () => {
    setup();
    const added = callsOf('addLayer').map((c) => ({ id: (c.args[0] as { id: string }).id, before: c.args[1] }));
    const wallBefore = added.filter((a) => a.id.startsWith('wf-unit-wall~')).map((a) => a.before);
    // Nothing above the walls exists yet in this map except the layers of later families, so all three share one anchor.
    expect(new Set(wallBefore).size).toBe(1);
    expect(wallBefore[0]).toBe('wf-unit-roof-lod');
    const ghost = added.find((a) => a.id.startsWith('wf-ghost-floor~'));
    expect(ghost?.before).toBe('wf-floor');
  });

  it('shows the level below as a ghost and nothing else, and never as a click target', () => {
    setup();
    expect(map.paint(groupLayerId('wf-ghost-floor', P1), 'fill-layer-opacity')).toBe(lightTheme.opacity.ghostBelow);
    expect(map.paint(groupLayerId('wf-ghost-floor', L2), 'fill-layer-opacity')).toBe(0);
    expect(map.paint(groupLayerId('wf-ghost-floor', L1), 'fill-layer-opacity')).toBe(0);
    map.setRendered([]);
    controller.on('click', () => undefined);
    map.fire('click', { point: { x: 1, y: 1 }, lngLat: { lng: 0, lat: 0 } });
    const query = callsOf('queryRenderedFeatures').at(-1)?.args[1] as { layers: string[] };
    expect(query.layers.every((id) => id.endsWith(`~${L1}`))).toBe(true);
    expect(query.layers.some((id) => id.includes('ghost'))).toBe(false);
  });

  it('can outline the level above and can switch the ghost off', () => {
    setup({ ghostAbove: true });
    expect(map.paint(groupLayerId('wf-ghost-edge', L2), 'line-layer-opacity')).toBe(lightTheme.opacity.ghostAbove);
    setup({ ghostFloors: false });
    expect(map.paint(groupLayerId('wf-ghost-floor', P1), 'fill-layer-opacity')).toBe(0);
  });

  it('draws no ghost floor on the low quality tier', () => {
    map = new FloorFakeMap();
    controller = attachVenue(map, venue, { Marker: FakeMarker, cartography: { theme: 'light' }, initialLevelId: L1 });
    controller.setQualityTier('low');
    createFloorController(controller, { motion: 'full', requestFrame: manualFrames().request });
    expect(map.paint(groupLayerId('wf-ghost-floor', P1), 'fill-layer-opacity')).toBe(0);
  });

  it('adds connector and ribbon layers and their sources', () => {
    setup();
    expect(map.sources.has('wf-connectors')).toBe(true);
    expect(map.sources.has('wf-route-ribbon')).toBe(true);
    expect(map.getLayer('wf-connector~level-l2')).toBeDefined();
    expect(map.getLayer('wf-connector-icon~level-l2')).toBeDefined();
  });

  it('removes everything it added when destroyed', () => {
    const floors = setup();
    floors.destroy();
    expect([...map.layers.keys()].some((id) => id.includes('~') || id === 'wf-route-ribbon')).toBe(false);
    expect(map.sources.has('wf-connectors')).toBe(false);
    floors.destroy();
  });
});

describe('floor switch (F1, F2)', () => {
  it('cross-fades with no frame showing both floors whole or neither, and never changes a filter', async () => {
    const floors = setup();
    const filters = callsOf('setFilter').length;
    const done = floors.setFloor(L2);
    const samples: Array<[number, number]> = [[opacityOf(L1), opacityOf(L2)]];
    frames.tick(0);
    for (let i = 0; i < 11; i++) {
      frames.tick(28);
      samples.push([opacityOf(L1), opacityOf(L2)]);
    }
    await done;
    for (const [a, b] of samples) {
      expect(a + b, `${a},${b}`).toBeGreaterThan(0.99);
      expect(a === 1 && b === 1).toBe(false);
    }
    expect(samples.some(([a, b]) => a > 0 && a < 1 && b > 0 && b < 1)).toBe(true);
    expect([opacityOf(L1), opacityOf(L2)]).toEqual([0, 1]);
    expect(callsOf('setFilter')).toHaveLength(filters);
    expect(floors.getFloor()).toBe(L2);
  });

  it('finishes within the floor duration, 280 ms', async () => {
    const floors = setup();
    const done = floors.setFloor(L2);
    frames.tick(0);
    frames.tick(270);
    expect(opacityOf(L2)).toBeLessThan(1);
    frames.tick(10);
    await done;
    expect(opacityOf(L2)).toBe(1);
    expect(frames.pending()).toBe(0);
  });

  it('slides the incoming level in from below when going up and from above when going down', async () => {
    const floors = setup();
    floors.setFloor(L2);
    frames.tick(0);
    frames.tick(28);
    expect(translateOf(L2)[1]).toBeGreaterThan(0);
    expect(translateOf(L1)[1]).toBeLessThan(0);
    frames.tick(400);
    await floors.settled();
    expect(translateOf(L2)).toEqual([0, 0]);
    expect(translateOf(L1)).toEqual([0, 0]);
    floors.setFloor(L1);
    frames.tick(0);
    frames.tick(28);
    expect(translateOf(L1)[1]).toBeLessThan(0);
    expect(translateOf(L2)[1]).toBeGreaterThan(0);
  });

  it('switches in one frame when asked not to animate', async () => {
    const floors = setup();
    await floors.setFloor(L2, { animate: false });
    expect([opacityOf(L1), opacityOf(L2)]).toEqual([0, 1]);
    expect(frames.pending()).toBe(0);
  });

  it('under reduced motion fades for 150 ms or less and never slides', async () => {
    const floors = setup({ motion: 'reduced' });
    const done = floors.setFloor(L2);
    const slides: number[] = [];
    for (let i = 0; i < 8; i++) {
      frames.tick(i === 0 ? 0 : 25);
      slides.push(translateOf(L2)[1], translateOf(L1)[1]);
    }
    await done;
    expect(slides.every((value) => value === 0)).toBe(true);
    expect(opacityOf(L2)).toBe(1);
    expect(frames.pending()).toBe(0);
  });

  it('can be interrupted: the last request wins and nothing is left half faded', async () => {
    const floors = setup();
    floors.setFloor(L2);
    frames.tick(0);
    frames.tick(100);
    const done = floors.setFloor(P1);
    frames.tick(0);
    frames.tick(400);
    await done;
    expect(floors.getFloor()).toBe(P1);
    expect([opacityOf(P1), opacityOf(L1), opacityOf(L2)]).toEqual([1, 0, 0]);
  });

  it('announces floorchange once per switch and ignores a switch to the same floor', async () => {
    const floors = setup();
    const seen: Array<{ floorId: string; previous: string }> = [];
    floors.on('floorchange', (event) => seen.push(event));
    await floors.setFloor(L1);
    await floors.setFloor(L2, { animate: false });
    expect(seen).toEqual([{ floorId: L2, previous: L1 }]);
  });

  it('follows a level change made on the controller, and rejects an unknown level', () => {
    const floors = setup();
    controller.setLevel(L2);
    expect(floors.getFloor()).toBe(L2);
    expect(() => floors.setFloor('nowhere')).toThrow(/Unknown level/);
  });

  it('points hit tests and marker covering at the active level', async () => {
    const floors = setup();
    await floors.setFloor(L2, { animate: false });
    controller.on('click', () => undefined);
    map.fire('click', { point: { x: 1, y: 1 }, lngLat: { lng: 0, lat: 0 } });
    const query = callsOf('queryRenderedFeatures').at(-1)?.args[1] as { layers: string[] };
    expect(query.layers[0]).toBe(groupLayerId('wf-unit-roof', L2));
    expect(query.layers.every((id) => id.endsWith(`~${L2}`))).toBe(true);
  });
});

describe('F6: state survives', () => {
  it('keeps selection and hover feature state across a floor change and a mode change', async () => {
    const floors = setup();
    const space = venue.spacesOnLevel(L1).find((s) => s.category === 'unit')!;
    controller.setSpaceState(space.id, { selected: true });
    const before = new Map(map.featureState);
    await floors.setFloor(L2, { animate: false });
    await floors.setFloorMode('stacked', { animate: false });
    await floors.setFloor(L1, { animate: false });
    expect(callsOf('removeFeatureState')).toHaveLength(0);
    for (const [key, state] of before) expect(map.featureState.get(key)).toEqual(state);
  });
});

describe('stacked view (F5)', () => {
  it('lifts each level by its index times the spacing and shows every level, the inactive ones dimmed', async () => {
    const floors = setup();
    await floors.setFloorMode('stacked', { animate: false });
    expect(floors.getFloorMode()).toBe('stacked');
    expect(map.paint(wall(P1), 'fill-extrusion-base')).toBe(0);
    expect(map.paint(wall(L1), 'fill-extrusion-base')).toBe(floorSpacing);
    expect(map.paint(wall(L2), 'fill-extrusion-base')).toBe(floorSpacing * 2);
    expect(map.paint(wall(L2), 'fill-extrusion-height')).toEqual(['+', floorSpacing * 2, ['get', 'height']]);
    expect(opacityOf(L1)).toBe(1);
    expect(opacityOf(P1)).toBe(lightTheme.opacity.stackedInactive);
    expect(opacityOf(L2)).toBe(lightTheme.opacity.stackedInactive);
    expect(floors.getAltitude(L2)).toBe(floorSpacing * 2);
  });

  it('draws floors as slabs and hides the flat fills, which cannot be raised', async () => {
    const floors = setup();
    await floors.setFloorMode('stacked', { animate: false });
    expect(map.paint(groupLayerId('wf-floor-slab', L1), 'fill-extrusion-opacity')).toBe(1);
    expect(map.paint(groupLayerId('wf-floor-slab', L1), 'fill-extrusion-base')).toBeCloseTo(floorSpacing - lightTheme.elevation.slabM, 10);
    expect(map.paint(groupLayerId('wf-floor', L1), 'fill-layer-opacity')).toBe(0);
    expect(map.paint(groupLayerId('wf-ghost-floor', P1), 'fill-layer-opacity')).toBe(0);
    await floors.setFloorMode('single', { animate: false });
    expect(map.paint(groupLayerId('wf-floor-slab', L1), 'fill-extrusion-opacity')).toBe(0);
    expect(map.paint(groupLayerId('wf-floor', L1), 'fill-layer-opacity')).toBe(1);
    expect(map.paint(wall(L2), 'fill-extrusion-base')).toBe(0);
  });

  it('raises labels to the active level and lifts the camera centre, then restores both', async () => {
    map = new FloorFakeMap();
    map.addLayer({ id: 'wf-label-unit' });
    frames = manualFrames();
    controller = attachVenue(map, venue, { Marker: FakeMarker, cartography: { theme: 'light' } });
    const floors = createFloorController(controller, { motion: 'full', requestFrame: frames.request });
    await floors.setFloorMode('stacked', { animate: false });
    expect(map.layers.get('wf-label-unit')?.layout).toMatchObject({ 'symbol-height-offset': ['+', floorSpacing, ['get', 'height']] });
    expect(map.camera.at(-2)).toEqual(['clamped', false]);
    expect(map.camera.at(-1)).toEqual(['elevation', floorSpacing]);
    await floors.setFloor(L2, { animate: false });
    expect(map.camera.at(-1)).toEqual(['elevation', floorSpacing * 2]);
    await floors.setFloorMode('single', { animate: false });
    expect(map.layers.get('wf-label-unit')?.layout).toMatchObject({ 'symbol-height-offset': ['get', 'height'] });
    expect(map.camera.at(-1)).toEqual(['elevation', 0]);
  });

  it('makes connectors span between floors', async () => {
    const floors = setup();
    await floors.setFloorMode('stacked', { animate: false });
    const data = map.data.get('wf-connectors') as { features: Array<{ properties: { id: string; levelId: string; base: number; top: number } }> };
    const shafts = data.features.filter((f) => f.properties.id === 'conn-elevator-east');
    const lower = shafts.find((f) => f.properties.levelId === L1)!;
    expect(lower.properties.top).toBe(floorSpacing * 2);
  });
});

describe('route in the floors', () => {
  function routeBetween(from: string, to: string): Route {
    const result = createLocalRouter(venue).routeSync({ origin: from, destination: to });
    if (!result.ok) throw new Error(result.message);
    return result.route;
  }

  function fakeRoute(route: Route, progress = 0) {
    let listener: (() => void) | undefined;
    const handle = {
      getRoutes: () => [route],
      getProgress: () => progress,
      onChange: (fn: () => void) => {
        listener = fn;
        return () => undefined;
      },
    };
    return { controller: handle as unknown as RouteController, fire: () => listener?.() };
  }

  it('draws the route as a ribbon only in the stacked view, and hides the flat route layers there', async () => {
    const floors = setup();
    for (const id of ['wf-route-line', 'wf-route-xray']) map.addLayer({ id });
    const route = fakeRoute(routeBetween('sp-p1-a', 'sp-cobalt-dental'));
    floors.attachRoute(route.controller);
    expect((map.data.get('wf-route-ribbon') as { features: unknown[] }).features).toHaveLength(0);
    await floors.setFloorMode('stacked', { animate: false });
    const features = (map.data.get('wf-route-ribbon') as { features: Array<{ properties: { levelId: string } }> }).features;
    expect(features.length).toBeGreaterThan(0);
    expect(new Set(features.map((f) => f.properties.levelId)).size).toBeGreaterThan(1);
    const visibility = (id: string) => callsOf('setLayoutProperty').filter((c) => c.args[0] === id && c.args[1] === 'visibility').at(-1)?.args[2];
    expect(visibility('wf-route-line')).toBe('none');
    await floors.setFloorMode('single', { animate: false });
    expect(visibility('wf-route-line')).toBe('visible');
    expect((map.data.get('wf-route-ribbon') as { features: unknown[] }).features).toHaveLength(0);
  });

  it('puts a marker at each floor change naming the mode and the level, and goes there when activated (R7)', () => {
    const floors = setup();
    const route = fakeRoute(routeBetween('sp-p1-a', 'sp-cobalt-dental'));
    floors.attachRoute(route.controller);
    const markers = FakeMarker.instances.filter((m) => m.getElement().classList.contains('wf-floor-change'));
    expect(markers.length).toBeGreaterThan(0);
    const element = markers[0]!.getElement();
    expect(element.textContent).toMatch(/(Elevator|Escalator|Stairs|Ramp) to /);
    expect(element.getAttribute('role')).toBe('button');
    expect(element.getAttribute('aria-label')).toMatch(/up|down/);
    element.click();
    expect(floors.getFloor()).not.toBe(P1);
    route.fire();
  });

  it('keeps floor-change markers on every level in the stacked view, raised to their level', async () => {
    const floors = setup();
    floors.attachRoute(fakeRoute(routeBetween('sp-p1-a', 'sp-cobalt-dental')).controller);
    await floors.setFloorMode('stacked', { animate: false });
    const markers = FakeMarker.instances.filter((m) => m.added && m.getElement().classList.contains('wf-floor-change'));
    expect(markers.length).toBeGreaterThan(0);
    for (const marker of markers) expect(marker.getElement().style.display).toBe('');
  });
});

describe('theme', () => {
  it('recolours every copy when the theme changes, with no layer re-added', () => {
    const floors = setup();
    const added = callsOf('addLayer').length;
    controller.setTheme('dark');
    expect(callsOf('addLayer')).toHaveLength(added);
    expect(map.paint(groupLayerId('wf-floor', L1), 'fill-color')).toBe(controller.getActiveTheme()?.color.floor);
    expect(floors.getFloor()).toBe(L1);
  });

  it('refuses a controller without the cartography option', () => {
    const flat = attachVenue(new FakeMap(), venue, { Marker: FakeMarker });
    expect(() => createFloorController(flat)).toThrow(/cartography/);
  });
});

describe('construction', () => {
  it('starts stacked when asked', () => {
    const floors = setup({ floorMode: 'stacked' });
    expect(floors.getFloorMode()).toBe('stacked');
    expect(map.paint(wall(L2), 'fill-extrusion-base')).toBe(floorSpacing * 2);
  });

  it('does not touch a timer or frame at construction', () => {
    const request = vi.fn();
    map = new FloorFakeMap();
    controller = attachVenue(map, venue, { Marker: FakeMarker, cartography: { theme: 'light' } });
    createFloorController(controller, { motion: 'full', requestFrame: request });
    expect(request).not.toHaveBeenCalled();
  });
});
