// @vitest-environment jsdom
import { parseVenue } from '@wayfind-sdk/core';
import type { VenuePoint } from '@wayfind-sdk/core';
import { greenfieldCommons } from '@wayfind-sdk/fixtures';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MarkerManager } from '../src/markers/MarkerManager.js';
import type { MarkerManagerOptions } from '../src/markers/MarkerManager.js';
import { destinationMarker, entranceMarker, hereMarker, stepMarker } from '../src/markers/presets.js';
import { applyMarkerVariables, markerVariables } from '../src/markers/styles.js';
import { FakeMap, FakeMarker } from '../src/testing/index.js';
import { lightTheme } from '../src/theme/index.js';

const venue = parseVenue(greenfieldCommons);
const L1 = 'level-l1';
const anchorUnit = venue.space('sp-aldermoor-fenwick')!;
const otherUnit = venue.space('sp-pretzel-post')!;
const outside: VenuePoint = { position: [venue.bounds(L1)[0], venue.bounds(L1)[1]], levelId: L1 };
const inside: VenuePoint = { position: anchorUnit.center, levelId: L1 };

let map: FakeMap;
let level: string;

function manager(extra: Partial<MarkerManagerOptions> = {}): MarkerManager {
  return new MarkerManager({ map, Marker: FakeMarker, venue, getLevel: () => level, occluders: ['wf-unit-roof'], roofHeightAt: () => 3, ...extra });
}
const el = () => document.createElement('div');
/** An element whose screen box is fixed, since jsdom has no layout. */
function withBox(box: () => { left: number; top: number; right: number; bottom: number }): HTMLElement {
  const element = el();
  element.getBoundingClientRect = () => box() as DOMRect;
  return element;
}

beforeEach(() => {
  map = new FakeMap();
  map.zoom = 19;
  FakeMarker.reset();
  level = L1;
});

describe('MarkerManager', () => {
  it('shows a marker only on its level, unless it is on every level', () => {
    const m = manager();
    const here = el();
    const everywhere = el();
    m.add({ at: outside, element: here });
    m.add({ at: outside, element: everywhere, allLevels: true });
    expect(here.style.display).toBe('');
    level = 'level-l2';
    m.refresh();
    expect(here.style.display).toBe('none');
    expect(everywhere.style.display).toBe('');
  });

  it('stacks nearer markers (larger screen y) above farther ones within a rank', () => {
    map.projector = ([x]) => ({ x: 0, y: x });
    const m = manager();
    const far = el();
    const near = el();
    m.add({ at: { position: [100, 0], levelId: L1 }, element: far });
    m.add({ at: { position: [400, 0], levelId: L1 }, element: near });
    expect(Number(near.style.zIndex)).toBeGreaterThan(Number(far.style.zIndex));
  });

  it('puts a higher rank above a lower one whatever their heights', () => {
    map.projector = ([x]) => ({ x: 0, y: x });
    const m = manager();
    const low = el();
    const high = el();
    m.add({ at: { position: [900, 0], levelId: L1 }, element: low });
    m.add({ at: { position: [10, 0], levelId: L1 }, element: high, rank: 'always' });
    expect(Number(high.style.zIndex)).toBeGreaterThan(Number(low.style.zIndex));
  });

  it('fades a marker hidden behind a block to 40% and never fades an always-visible one', () => {
    map.setRendered([{ properties: { id: otherUnit.id } }]);
    const m = manager();
    const normal = el();
    const always = el();
    m.add({ at: outside, element: normal });
    m.add({ at: outside, element: always, rank: 'always' });
    expect(normal.style.filter).toBe('opacity(0.4)');
    expect(always.style.filter).toBe('');
    expect(map.calls.filter((c) => c.method === 'queryRenderedFeatures').every((c) => (c.args[1] as { layers: string[] }).layers[0] === 'wf-unit-roof')).toBe(true);
  });

  it('does not fade a marker standing inside the block the query hits', () => {
    map.setRendered([{ properties: { id: anchorUnit.id } }]);
    const m = manager();
    const element = el();
    m.add({ at: inside, element });
    expect(element.style.filter).toBe('');
  });

  it('does no occlusion query without occluders (flat mode)', () => {
    const m = manager({ occluders: [] });
    m.add({ at: outside, element: el() });
    expect(map.calls.some((c) => c.method === 'queryRenderedFeatures')).toBe(false);
  });

  it('hides a lower-ranked marker that collides with a higher-ranked one', () => {
    const m = manager();
    const normal = withBox(() => ({ left: 0, top: 0, right: 20, bottom: 20 }));
    const high = withBox(() => ({ left: 0, top: 0, right: 20, bottom: 20 }));
    const always = withBox(() => ({ left: 0, top: 0, right: 20, bottom: 20 }));
    m.add({ at: outside, element: normal });
    m.add({ at: outside, element: high, rank: 'high' });
    expect(normal.style.visibility).toBe('hidden');
    expect(high.style.visibility).toBe('');
    m.add({ at: outside, element: always, rank: 'always' });
    expect(high.style.visibility).toBe('hidden');
    expect(always.style.visibility).toBe('');
  });

  it('keeps markers that do not overlap', () => {
    const m = manager();
    const a = withBox(() => ({ left: 0, top: 0, right: 20, bottom: 20 }));
    const b = withBox(() => ({ left: 50, top: 0, right: 70, bottom: 20 }));
    m.add({ at: outside, element: a });
    m.add({ at: outside, element: b });
    expect(a.style.visibility).toBe('');
    expect(b.style.visibility).toBe('');
  });

  it('lifts a roof-altitude marker by height times scale times sin(pitch), and none at pitch 0', () => {
    const m = manager();
    const element = el();
    m.add({ at: outside, element, altitude: 'roof' });
    expect(element.style.translate).toBe('');
    map.pitch = 60;
    m.refresh();
    const lift = Number(/-(\d+)px/.exec(element.style.translate)?.[1]);
    const ppm = (512 * 2 ** 19) / (40_075_016.686 * Math.cos((outside.position[1] * Math.PI) / 180));
    expect(lift).toBeCloseTo(Math.round(3 * ppm * Math.sin(Math.PI / 3)), 0);
  });

  it('passes flat and anchor to the marker constructor', () => {
    manager().add({ at: outside, element: el(), flat: true, anchor: 'bottom' });
    expect(FakeMarker.instances[0]?.options).toMatchObject({ pitchAlignment: 'map', rotationAlignment: 'map', anchor: 'bottom' });
    manager().add({ at: outside, element: el() });
    expect(FakeMarker.instances[1]?.options.pitchAlignment).toBeUndefined();
  });

  it('is a labelled button with keyboard support when it has onActivate', () => {
    const onActivate = vi.fn();
    const element = el();
    const handle = manager().add({ at: outside, element, label: 'Shop', onActivate });
    expect(element.getAttribute('role')).toBe('button');
    expect(element.getAttribute('aria-label')).toBe('Shop');
    expect(element.tabIndex).toBe(0);
    element.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    element.dispatchEvent(new KeyboardEvent('keydown', { key: ' ' }));
    element.dispatchEvent(new KeyboardEvent('keydown', { key: 'a' }));
    element.click();
    expect(onActivate).toHaveBeenCalledTimes(3);
    handle.remove();
    element.click();
    expect(onActivate).toHaveBeenCalledTimes(3);
  });

  it('is an image with a name when labelled but not interactive, and plain otherwise', () => {
    const named = el();
    const plain = el();
    const m = manager();
    m.add({ at: outside, element: named, label: 'Here' });
    m.add({ at: outside, element: plain });
    expect(named.getAttribute('role')).toBe('img');
    expect(plain.hasAttribute('role')).toBe(false);
  });

  it('refreshes on camera moves at most every 100 ms, and always when the camera settles', () => {
    map.projector = () => ({ x: 0, y: 10 });
    const m = manager();
    const element = el();
    m.add({ at: outside, element });
    let y = 10;
    map.projector = () => ({ x: 0, y: (y += 100) });
    const now = vi.spyOn(performance, 'now');
    now.mockReturnValue(10_000);
    map.fire('move');
    const first = element.style.zIndex;
    now.mockReturnValue(10_050);
    map.fire('move');
    expect(element.style.zIndex).toBe(first);
    now.mockReturnValue(10_200);
    map.fire('move');
    expect(element.style.zIndex).not.toBe(first);
    const settled = element.style.zIndex;
    map.fire('moveend');
    expect(element.style.zIndex).not.toBe(settled);
    now.mockRestore();
  });

  it('reports always-visible markers on this level when markers or the level change, not on camera moves', () => {
    const onAlwaysChange = vi.fn();
    const m = manager({ onAlwaysChange });
    const handle = m.add({ at: outside, element: el(), rank: 'always' });
    m.add({ at: outside, element: el() });
    expect(onAlwaysChange).toHaveBeenLastCalledWith([outside]);
    const calls = onAlwaysChange.mock.calls.length;
    map.fire('moveend');
    map.fire('idle');
    expect(onAlwaysChange).toHaveBeenCalledTimes(calls);
    level = 'level-l2';
    m.refresh();
    expect(onAlwaysChange).toHaveBeenLastCalledWith([]);
    level = L1;
    m.refresh();
    expect(onAlwaysChange).toHaveBeenLastCalledWith([outside]);
    handle.remove();
    expect(onAlwaysChange).toHaveBeenLastCalledWith([]);
  });

  it('removes its listeners and markers on destroy', () => {
    const m = manager();
    m.add({ at: outside, element: el() });
    m.destroy();
    expect(map.listenerCount()).toBe(0);
    expect(FakeMarker.instances[0]?.added).toBe(false);
  });
});

describe('presets and styles', () => {
  it('builds the pulse with a ring and a dot, using only DOM nodes', () => {
    const element = hereMarker();
    expect(element.querySelector('.wf-here-ring')).not.toBeNull();
    expect(element.querySelector('.wf-here-dot')).not.toBeNull();
    expect(destinationMarker().querySelector('.wf-pin')).not.toBeNull();
  });

  it('writes text with textContent so markup in a name stays text', () => {
    const element = entranceMarker('<img src=x onerror=alert(1)>');
    expect(element.querySelector('img')).toBeNull();
    expect(element.textContent).toBe('<img src=x onerror=alert(1)>');
    expect(stepMarker(3).textContent).toBe('3');
  });

  it('fills CSS variables from the theme', () => {
    const element = el();
    applyMarkerVariables(element, lightTheme);
    expect(element.style.getPropertyValue('--wf-here')).toBe(lightTheme.color.marker.here);
    expect(markerVariables(lightTheme)['--wf-destination']).toBe(lightTheme.color.marker.destination);
  });
});
