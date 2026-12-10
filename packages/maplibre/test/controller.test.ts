// @vitest-environment jsdom
import { createQuality } from '../src/quality/create.js';
import { TIER_SETTINGS } from '../src/quality/tiers.js';
import { parseVenue } from '@wayfind-sdk/core';
import { harbourMall } from '@wayfind-sdk/fixtures';
import { FakeMap, FakeMarker } from '../src/testing/index.js';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { attachVenue } from '../src/controller.js';
import { LAYER_IDS, levelFilter, SOURCE_IDS } from '../src/venue-layers.js';
import type { AttachVenueOptions } from '../src/types.js';

const venue = parseVenue(harbourMall);
const level1 = venue.levels.find((l) => l.id === 'level-1')!;
const level2 = venue.levels.find((l) => l.id === 'level-2')!;
const unit1 = venue.spacesOnLevel(level1.id).find((s) => s.category === 'unit' && venue.occupantsOfSpace(s.id).length > 0)!;
const spaceId = unit1.id;

let map: FakeMap;
function attach(options: Partial<AttachVenueOptions> = {}) {
  return attachVenue(map, venue, { Marker: FakeMarker, ...options });
}
const callsOf = (method: string) => map.calls.filter((c) => c.method === method);

beforeEach(() => {
  map = new FakeMap();
  FakeMarker.reset();
});

describe('controller', () => {
  it('attach adds two sources and three layers', () => {
    attach();
    expect(callsOf('addSource').map((c) => c.args[0])).toEqual([SOURCE_IDS.levels, SOURCE_IDS.spaces]);
    expect(callsOf('addLayer')).toHaveLength(3);
  });

  it('initial level is the venue default', () => {
    expect(attach().getLevel()).toBe(venue.defaultLevelId);
    const other = attachVenue(new FakeMap(), venue, { Marker: FakeMarker, initialLevelId: level2.id });
    expect(other.getLevel()).toBe(level2.id);
  });

  it('setLevel updates filters and emits levelchange once', () => {
    const c = attach();
    const handler = vi.fn();
    c.on('levelchange', handler);
    c.setLevel(level2.id);
    c.setLevel(level2.id);
    expect(handler).toHaveBeenCalledTimes(1);
    expect(handler).toHaveBeenCalledWith({ levelId: level2.id, previous: level1.id });
    const filters = callsOf('setFilter');
    expect(filters.map((f) => f.args[0])).toEqual(Object.values(LAYER_IDS));
    for (const f of filters) expect(f.args[1]).toEqual(levelFilter(level2.id));
  });

  it('setLevel with an unknown level throws', () => {
    const c = attach();
    expect(() => c.setLevel('nope')).toThrow();
    expect(c.getLevel()).toBe(level1.id);
  });

  it('labels use textContent and only the current level\'s are added', () => {
    const c = attach({ labels: (s) => (s.id === spaceId ? '<img src=x onerror=alert(1)>' : undefined) });
    expect(FakeMarker.instances).toHaveLength(1);
    const el = FakeMarker.instances[0]!.getElement();
    expect(el.className).toBe('wayfind-label');
    expect(el.textContent).toBe('<img src=x onerror=alert(1)>');
    expect(el.querySelector('img')).toBeNull();
    c.destroy();

    FakeMarker.reset();
    const map2 = new FakeMap();
    const c2 = attachVenue(map2, venue, { Marker: FakeMarker, labels: true });
    const expected = venue.spacesOnLevel(level1.id).filter((s) => ['unit', 'restroom'].includes(s.category));
    const level1Count = FakeMarker.instances.filter((m) => m.added).length;
    expect(level1Count).toBeGreaterThan(0);
    expect(level1Count).toBeLessThanOrEqual(expected.length);
    const names = FakeMarker.instances.map((m) => m.getElement().textContent);
    expect(names).toContain(venue.occupantsOfSpace(spaceId)[0]!.name);
    c2.setLevel(level2.id);
    const active = FakeMarker.instances.filter((m) => m.added);
    const level2Names = venue.spacesOnLevel(level2.id).flatMap((s) => [...venue.occupantsOfSpace(s.id).map((o) => o.name), s.name]);
    for (const m of active) expect(level2Names).toContain(m.getElement().textContent);
  });

  it('labels hide below labelMinZoom', () => {
    attach({ labels: true, labelMinZoom: 18 });
    const el = FakeMarker.instances[0]!.getElement();
    map.zoom = 17;
    map.fire('zoom');
    expect(el.style.display).toBe('none');
    map.zoom = 18;
    map.fire('zoom');
    expect(el.style.display).toBe('');
  });

  it('setSpaceState sets and clears feature state', () => {
    const c = attach();
    c.setSpaceState(spaceId, { selected: true, color: '#123456' });
    expect(map.featureState.get(`${SOURCE_IDS.spaces}/${spaceId}`)).toEqual({ selected: true, color: '#123456' });
    c.setSpaceState(spaceId, null);
    expect(map.featureState.has(`${SOURCE_IDS.spaces}/${spaceId}`)).toBe(false);
    expect(() => c.setSpaceState('nope', {})).toThrow();
  });

  it('click maps rendered features to spaces and occupants', () => {
    const c = attach();
    const handler = vi.fn();
    c.on('click', handler);
    map.setRendered([{ properties: { id: spaceId } }, { properties: { id: 'unknown' } }]);
    map.fire('click', { point: { x: 1, y: 2 }, lngLat: { lng: -30, lat: 45 } });
    const event = handler.mock.calls[0]![0];
    expect(event.point).toEqual({ position: [-30, 45], levelId: level1.id });
    expect(event.spaces.map((s: { id: string }) => s.id)).toEqual([spaceId]);
    expect(event.occupants).toEqual(venue.occupantsOfSpace(spaceId));
    expect(callsOf('queryRenderedFeatures')[0]!.args[1]).toEqual({ layers: [LAYER_IDS.spaceFill] });

    map.setRendered([]);
    map.fire('click', { point: {}, lngLat: { lng: 0, lat: 0 } });
    expect(handler.mock.calls[1]![0].spaces).toEqual([]);
    expect(handler.mock.calls[1]![0].occupants).toEqual([]);
  });

  it('hover sets and clears state and cursor', () => {
    attach();
    map.setRendered([{ properties: { id: spaceId } }]);
    map.fire('mousemove', { point: {} });
    expect(map.featureState.get(`${SOURCE_IDS.spaces}/${spaceId}`)).toEqual({ hover: true });
    expect(map.canvas.style.cursor).toBe('pointer');
    map.setRendered([]);
    map.fire('mousemove', { point: {} });
    expect(map.featureState.get(`${SOURCE_IDS.spaces}/${spaceId}`)).toEqual({ hover: false });
    expect(map.canvas.style.cursor).toBe('');
  });

  it('controller: a hover predicate limits hover state and the pointer cursor', () => {
    const other = venue.spacesOnLevel(level1.id).find((s) => s.id !== spaceId)!;
    attach({ hover: (space) => space.id === spaceId });
    map.setRendered([{ properties: { id: other.id } }]);
    map.fire('mousemove', { point: {} });
    expect(map.featureState.has(`${SOURCE_IDS.spaces}/${other.id}`)).toBe(false);
    expect(map.canvas.style.cursor).toBe('');
    map.setRendered([{ properties: { id: other.id } }, { properties: { id: spaceId } }]);
    map.fire('mousemove', { point: {} });
    expect(map.featureState.get(`${SOURCE_IDS.spaces}/${spaceId}`)).toEqual({ hover: true });
    expect(map.canvas.style.cursor).toBe('pointer');
  });

  it('controller: hover false registers no move listener', () => {
    attach({ hover: false });
    expect(map.listeners.has('mousemove')).toBe(false);
  });

  it('addMarker respects level and allLevels', () => {
    const c = attach();
    const here = document.createElement('div');
    const there = document.createElement('div');
    const everywhere = document.createElement('div');
    const at = { position: [-30, 45] as const, levelId: level1.id };
    c.addMarker({ at, element: here });
    const handle = c.addMarker({ at: { ...at, levelId: level2.id }, element: there });
    c.addMarker({ at: { ...at, levelId: level2.id }, element: everywhere, allLevels: true });
    expect([here, there, everywhere].map((e) => e.style.display)).toEqual(['', 'none', '']);
    c.setLevel(level2.id);
    expect([here, there, everywhere].map((e) => e.style.display)).toEqual(['none', '', '']);
    handle.setPoint({ ...at, levelId: level1.id });
    expect(there.style.display).toBe('none');
    expect(FakeMarker.instances[1]!.lngLat).toEqual([-30, 45]);
    handle.remove();
    expect(FakeMarker.instances[1]!.added).toBe(false);
  });

  it('on returns an unsubscribe function', () => {
    const c = attach();
    const handler = vi.fn();
    const off = c.on('click', handler);
    off();
    map.fire('click', { point: {}, lngLat: { lng: 0, lat: 0 } });
    expect(handler).not.toHaveBeenCalled();
  });

  it('destroy removes everything and is idempotent', () => {
    const c = attach({ labels: true });
    c.addMarker({ at: { position: [0, 0], levelId: level1.id }, element: document.createElement('div') });
    c.destroy();
    expect(map.layers.size).toBe(0);
    expect(map.sources.size).toBe(0);
    expect(map.listenerCount()).toBe(0);
    expect(FakeMarker.instances.every((m) => !m.added)).toBe(true);
    expect(() => c.destroy()).not.toThrow();
  });
});

describe('controller, 3D cartography', () => {
  const callsFor = (method: string) => map.calls.filter((c) => c.method === method);

  it('adds four sources, eleven layers and the root light', () => {
    attach({ cartography: true });
    expect(callsFor('addSource').map((c) => c.args[0])).toEqual(['wf-floors', 'wf-units', 'wf-roofs', 'wf-focus']);
    expect(callsFor('addLayer')).toHaveLength(11);
    expect(callsFor('setLight')).toHaveLength(1);
  });

  it('puts selection and hover state on both the unit and roof sources', () => {
    const controller = attach({ cartography: true });
    controller.setSpaceState(spaceId, { selected: true });
    expect(callsFor('setFeatureState').map((c) => (c.args[0] as { source: string }).source)).toEqual(['wf-units', 'wf-roofs']);
    controller.setSpaceState(spaceId, null);
    expect(callsFor('removeFeatureState')).toHaveLength(2);
  });

  it('setTheme repaints in place: paint properties and light, no new sources or layers, and an event', () => {
    const controller = attach({ cartography: true, labels: false });
    const before = { sources: callsFor('addSource').length, layers: callsFor('addLayer').length };
    const seen: string[] = [];
    controller.on('themechange', ({ theme }) => seen.push(theme.name));
    controller.setTheme('dark');
    expect(seen).toEqual(['wayfind-dark']);
    expect(controller.getActiveTheme()?.scheme).toBe('dark');
    expect(controller.theme.routeColor).toBe(controller.getActiveTheme()?.color.route.line);
    expect(callsFor('addSource')).toHaveLength(before.sources);
    expect(callsFor('addLayer')).toHaveLength(before.layers);
    expect(callsFor('setPaintProperty').length).toBeGreaterThan(10);
    expect(callsFor('setLight')).toHaveLength(2);
  });

  it('setTheme needs the cartography option', () => {
    expect(() => attach().setTheme('dark')).toThrow(/cartography/);
    expect(attach().getActiveTheme()).toBeNull();
  });

  it('changing level re-filters every cartography layer but the background', () => {
    const controller = attach({ cartography: true });
    controller.setLevel(level2.id);
    const filtered = callsFor('setFilter').map((c) => c.args[0]);
    expect(filtered).toContain('wf-unit-wall');
    expect(filtered).toContain('wf-unit-roof');
    expect(filtered).not.toContain('wf-background');
  });

  it('ready resolves at the first idle and destroy removes everything it added', async () => {
    const controller = attach({ cartography: true });
    let resolved = false;
    void controller.ready.then(() => (resolved = true));
    map.fire('idle');
    await controller.ready;
    expect(resolved).toBe(true);
    controller.destroy();
    expect(map.layers.size).toBe(0);
    expect(map.sources.size).toBe(0);
    expect(map.listenerCount()).toBe(0);
  });
});

describe('controller quality', () => {
  it('has no tier until createQuality is used', () => {
    const controller = attach();
    expect(controller.getQualityTier()).toBeNull();
    expect(callsOf('setPixelRatio')).toHaveLength(0);
  });

  it('applies a fixed tier and reports it', () => {
    const controller = attach({ cartography: true });
    const quality = createQuality(controller, 'low');
    expect(controller.getQualityTier()).toBe('low');
    expect(quality.tier).toBe('low');
    expect(callsOf('setPixelRatio')).toHaveLength(1);
  });

  it('keeps the tiers\' literal switches in step with their settings', () => {
    // The controller and the floor controller test for `low` by name; this fails if a tier changes without them.
    expect(Object.entries(TIER_SETTINGS).filter(([, s]) => !s.markerOcclusion || !s.ghostFloors).map(([name]) => name)).toEqual(['low']);
  });

  it.each([
    ['high', 1],
    ['low', 0],
  ] as const)('on %s asks the map %i times whether a block hides a marker', (tier, queries) => {
    const controller = attach({ cartography: true });
    createQuality(controller, tier);
    const before = callsOf('queryRenderedFeatures').length;
    controller.addMarker({ at: { position: unit1.center, levelId: level1.id }, element: document.createElement('div') });
    expect(callsOf('queryRenderedFeatures').length - before).toBe(queries);
  });

  it('restores quality effects after the WebGL context comes back, and stops listening on dispose', () => {
    const canvas = document.createElement('canvas');
    (map as unknown as { canvas: unknown }).canvas = canvas;
    const quality = createQuality(attach({ cartography: true }), 'balanced');
    const before = callsOf('setPixelRatio').length;
    canvas.dispatchEvent(new Event('webglcontextrestored'));
    expect(callsOf('setPixelRatio')).toHaveLength(before + 1);
    expect(callsOf('triggerRepaint')).toHaveLength(1);
    quality.dispose();
    canvas.dispatchEvent(new Event('webglcontextrestored'));
    expect(callsOf('triggerRepaint')).toHaveLength(1);
  });
});
