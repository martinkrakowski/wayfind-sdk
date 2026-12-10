// @vitest-environment jsdom
import { parseVenue } from '@wayfind-sdk/core';
import { greenfieldCommons } from '@wayfind-sdk/fixtures';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createInteraction } from '../src/interaction/index.js';
import { pickSpaces } from '../src/interaction/picking.js';
import { attachVenue } from '../src/controller.js';
import { FakeMap, FakeMarker } from '../src/testing/index.js';
import type { AttachVenueOptions, VenueMapController } from '../src/types.js';

const venue = parseVenue(greenfieldCommons);
const UNIT = 'sp-oakmere-optical';
const OTHER = 'sp-aldermoor-fenwick';
const [first, second] = venue.levels;

let map: FakeMap;
let host: HTMLElement;
function attach(options: Partial<AttachVenueOptions> = {}): VenueMapController {
  return attachVenue(map, venue, { Marker: FakeMarker, cartography: true, interaction: createInteraction, reducedMotion: true, ...options });
}
const stateOf = (source: string, id: string): Record<string, unknown> | undefined => map.featureState.get(`${source}/${id}`);
const region = (): string => host.querySelector('output')?.textContent?.trim() ?? '';
const press = (key: string): void => {
  host.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
};

beforeEach(() => {
  map = new FakeMap();
  host = document.createElement('div');
  map.canvas.parentElement = host;
  FakeMarker.reset();
});

describe('interaction: controller', () => {
  it('select marks and lifts the unit on both sources, announces it and emits select', () => {
    const c = attach();
    const seen = vi.fn();
    c.on('select', seen);
    c.select(UNIT);
    for (const source of ['wf-units', 'wf-roofs']) expect(stateOf(source, UNIT)).toMatchObject({ selected: true, lift: 0.6 });
    expect(c.getSelected()).toBe(UNIT);
    expect(seen).toHaveBeenCalledWith({ unitId: UNIT });
    expect(region()).toMatch(/selected$/);
    c.select(null);
    expect(stateOf('wf-units', UNIT)).toMatchObject({ selected: false, lift: 0 });
    expect(region()).toBe('Selection cleared');
    expect(seen).toHaveBeenLastCalledWith({ unitId: null });
  });

  it('selecting the same unit again does nothing, and an unknown unit throws', () => {
    const c = attach();
    const seen = vi.fn();
    c.on('select', seen);
    c.select(UNIT);
    c.select(UNIT);
    expect(seen).toHaveBeenCalledTimes(1);
    expect(() => c.select('nope')).toThrow(/Unknown space/);
  });

  it('a disabled unit cannot be selected or hovered, and disabling the selected one clears it', () => {
    const c = attach();
    c.setDisabled([UNIT]);
    expect(stateOf('wf-units', UNIT)).toEqual({ disabled: true });
    c.select(UNIT);
    expect(c.getSelected()).toBeNull();
    map.setRendered([{ properties: { id: UNIT } }]);
    map.fire('mousemove', { point: { x: 1, y: 1 } });
    expect(stateOf('wf-units', UNIT)?.hover).toBeUndefined();
    c.setDisabled([]);
    c.select(OTHER);
    const seen = vi.fn();
    c.on('select', seen);
    c.setDisabled([OTHER]);
    expect(c.getSelected()).toBeNull();
    expect(seen).toHaveBeenCalledWith({ unitId: null });
  });

  it('hover events report the unit under a fine pointer and then null', () => {
    const c = attach();
    const seen = vi.fn();
    c.on('hover', seen);
    map.setRendered([{ properties: { id: UNIT } }]);
    map.fire('mousemove', { point: { x: 1, y: 1 } });
    map.setRendered([]);
    map.fire('mousemove', { point: { x: 9, y: 9 } });
    expect(seen.mock.calls).toEqual([[{ unitId: UNIT }], [{ unitId: null }]]);
  });

  it('a coarse pointer registers no hover listener, and interactive false registers neither hover nor click', () => {
    const original = globalThis.matchMedia;
    globalThis.matchMedia = ((query: string) => ({ matches: query.includes('pointer: coarse') })) as unknown as typeof matchMedia;
    try {
      attach();
      expect(map.listeners.has('mousemove')).toBe(false);
    } finally {
      globalThis.matchMedia = original;
    }
    const quiet = new FakeMap();
    attachVenue(quiet, venue, { Marker: FakeMarker, interactive: false });
    expect(quiet.listeners.has('click')).toBe(false);
    expect(quiet.listeners.has('mousemove')).toBe(false);
  });

  it('selectOnClick selects the first enabled unit and an empty click clears it', () => {
    const c = attach({ selectOnClick: true });
    map.setRendered([{ properties: { id: UNIT } }]);
    map.fire('click', { point: { x: 1, y: 1 }, lngLat: { lng: 0, lat: 0 } });
    expect(c.getSelected()).toBe(UNIT);
    map.setRendered([]);
    map.fire('click', { point: { x: 1, y: 1 }, lngLat: { lng: 0, lat: 0 } });
    expect(c.getSelected()).toBeNull();
  });

  it('a click only reports when selectOnClick is off', () => {
    const c = attach();
    map.setRendered([{ properties: { id: UNIT } }]);
    map.fire('click', { point: { x: 1, y: 1 }, lngLat: { lng: 0, lat: 0 } });
    expect(c.getSelected()).toBeNull();
  });

  it('focus draws the ring and pans to a unit that is out of view, instantly under reduced motion', () => {
    const c = attach();
    map.inView = () => false;
    c.setFocusedUnit(UNIT);
    expect(c.getFocusedUnit()).toBe(UNIT);
    const ease = map.calls.find((call) => call.method === 'easeTo');
    expect(ease).toBeDefined();
    expect(ease?.args[0]).toMatchObject({ duration: 0 });
    c.setFocusedUnit(null);
    expect(c.getFocusedUnit()).toBeNull();
  });

  it('lists the named units in view on the floor, sorted by name, and none outside the view', () => {
    const c = attach();
    const names = c.getUnitsInView().map((unit) => unit.name);
    expect(names.length).toBeGreaterThan(5);
    expect(names).toEqual(names.toSorted((a, b) => a.localeCompare(b)));
    map.inView = () => false;
    expect(c.getUnitsInView()).toEqual([]);
  });

  it('announces a floor change', () => {
    const c = attach();
    const other = venue.levels.find((level) => level.id !== c.getLevel());
    if (!other) throw new Error('fixture needs two levels');
    c.setLevel(other.id);
    expect(region()).toMatch(/^Showing /);
  });

  it('Page Up and Page Down move between floors, Escape clears the selection, Enter selects the focused unit', () => {
    const c = attach();
    if (!first || !second) throw new Error('fixture needs two levels');
    expect(c.getLevel()).toBe(venue.defaultLevelId);
    c.setLevel(first.id);
    press('PageUp');
    expect(c.getLevel()).toBe(second.id);
    press('PageDown');
    expect(c.getLevel()).toBe(first.id);
    c.setFocusedUnit(UNIT);
    press('Enter');
    expect(c.getSelected()).toBe(UNIT);
    press('Escape');
    expect(c.getSelected()).toBeNull();
  });

  it('names the map for assistive technology, from the venue or from ariaLabel, and reads messages overrides', () => {
    const setAttribute = vi.fn();
    map.canvas.setAttribute = setAttribute;
    attach({ messages: { selected: '{name} choisi' } });
    expect(setAttribute.mock.calls[0]?.[1]).toMatch(/map$/);
    host = document.createElement('div');
    map.canvas.parentElement = host;
    const c = attach({ ariaLabel: 'Plan du centre', messages: { selected: '{name} choisi' } });
    expect(setAttribute).toHaveBeenLastCalledWith('aria-label', 'Plan du centre');
    c.select(UNIT);
    expect(region()).toMatch(/choisi$/);
    expect(c.messages.selected).toBe('{name} choisi');
  });

  it('without the interaction option selection throws and announcing does nothing', () => {
    const plain = attachVenue(new FakeMap(), venue, { Marker: FakeMarker, cartography: true });
    expect(() => plain.select(UNIT)).toThrow(/interaction option/);
    expect(() => plain.announce('hello')).not.toThrow();
  });

  it('destroy removes the live region and the key listener', () => {
    const c = attach();
    c.destroy();
    expect(host.querySelector('output')).toBeNull();
    press('PageUp');
    expect(c.getLevel()).toBe(venue.defaultLevelId);
  });
});

describe('interaction: picking', () => {
  const layers = ['wf-unit-roof'];

  it('asks for the exact point first and widens to a box only when nothing is there', () => {
    map.setRendered([]);
    pickSpaces(map, venue, layers, { x: 100, y: 50 }, 10);
    const queries = map.calls.filter((call) => call.method === 'queryRenderedFeatures').map((call) => call.args[0]);
    expect(queries).toEqual([{ x: 100, y: 50 }, [[90, 40], [110, 60]]]);
  });

  it('does not widen when the point hits, or when there is no tolerance', () => {
    map.setRendered([{ properties: { id: UNIT } }]);
    expect(pickSpaces(map, venue, layers, { x: 1, y: 1 }, 10).map((space) => space.id)).toEqual([UNIT]);
    map.setRendered([]);
    pickSpaces(map, venue, layers, { x: 1, y: 1 }, 0);
    expect(map.calls.filter((call) => call.method === 'queryRenderedFeatures')).toHaveLength(2);
  });
});
