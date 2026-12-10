// @vitest-environment jsdom
import { parseVenue } from '@wayfind-sdk/core';
import { greenfieldCommons } from '@wayfind-sdk/fixtures';
import { beforeEach, describe, expect, it } from 'vitest';
import { attachVenue } from '../src/controller.js';
import { BLANK_IMAGE_ID, BLOCKER_SOURCE_ID, LABEL_LAYER_IDS, LABEL_SOURCE_ID } from '../src/labels/layers.js';
import { FakeMap, FakeMarker } from '../src/testing/index.js';
import { darkTheme } from '../src/theme/index.js';
import type { AttachVenueOptions } from '../src/types.js';

const venue = parseVenue(greenfieldCommons);

class SourceMap extends FakeMap {
  readonly data: unknown[] = [];
  override getSource(id: string): unknown {
    return this.sources.has(id) ? { setData: (d: unknown) => this.data.push(d) } : undefined;
  }
}

let map: SourceMap;
function attach(options: Partial<AttachVenueOptions> = {}) {
  return attachVenue(map, venue, { Marker: FakeMarker, cartography: true, labels: true, ...options });
}
const calls = (method: string) => map.calls.filter((c) => c.method === method);
const filterOf = (id: string) => JSON.stringify(map.layers.get(id)?.filter);

beforeEach(() => {
  map = new SourceMap();
  FakeMarker.reset();
});

describe('symbol labels in the controller', () => {
  it('adds the label sources and four label layers above the cartography, and no DOM labels', () => {
    attach();
    expect(map.sources.has(LABEL_SOURCE_ID)).toBe(true);
    expect(map.sources.has(BLOCKER_SOURCE_ID)).toBe(true);
    const order = [...map.layers.keys()];
    for (const id of Object.values(LABEL_LAYER_IDS)) expect(order.indexOf(id)).toBeGreaterThan(order.indexOf('wf-unit-roof'));
    expect(map.images.has(BLANK_IMAGE_ID)).toBe(true);
    expect(FakeMarker.instances.filter((m) => m.getElement().className.includes('wayfind-label'))).toHaveLength(0);
  });

  it('keeps DOM labels in flat mode, and adds no label layers', () => {
    attach({ cartography: false });
    expect(map.layers.has(LABEL_LAYER_IDS.unit)).toBe(false);
    expect(FakeMarker.instances.length).toBeGreaterThan(0);
  });

  it('draws no symbol labels when labels are off', () => {
    attach({ labels: false });
    expect(map.layers.has(LABEL_LAYER_IDS.unit)).toBe(false);
    expect(() => attach({ labels: false }).setPinnedLabels([])).toThrow(/cartography and labels/);
  });

  it('moves every label filter to the new level', () => {
    const c = attach();
    c.setLevel('level-l2');
    for (const id of Object.values(LABEL_LAYER_IDS)) expect(filterOf(id)).toContain('level-l2');
  });

  it('pins labels: the pinned layer takes them and the plain layer drops them', () => {
    const c = attach();
    c.setPinnedLabels(['sp-pretzel-post']);
    expect(filterOf(LABEL_LAYER_IDS.pinned)).toContain('sp-pretzel-post');
    expect(filterOf(LABEL_LAYER_IDS.unit)).toContain('sp-pretzel-post');
    expect(filterOf(LABEL_LAYER_IDS.unit)).toContain('"!"');
    expect(() => c.setPinnedLabels(['nope'])).toThrow(/Unknown space/);
  });

  it('rescales text and icons, and refuses a scale that is not positive', () => {
    const c = attach();
    c.setLabelScale(1.5);
    expect(calls('setLayoutProperty').some((x) => x.args[0] === LABEL_LAYER_IDS.amenity && x.args[1] === 'icon-size' && x.args[2] === 1.5)).toBe(true);
    expect(calls('setLayoutProperty').some((x) => x.args[0] === LABEL_LAYER_IDS.unit && x.args[1] === 'text-size')).toBe(true);
    expect(() => c.setLabelScale(0)).toThrow();
    expect(() => c.setLabelScale(Number.NaN)).toThrow();
  });

  it('recolours the labels on a theme change', () => {
    const c = attach();
    c.setTheme(darkTheme);
    const paints = calls('setPaintProperty').filter((x) => x.args[0] === LABEL_LAYER_IDS.unit && x.args[1] === 'text-color');
    expect(JSON.stringify(paints.at(-1)?.args[2])).toContain(darkTheme.color.label.text);
  });

  it('sends feature state to the label source too, so a selected block restyles its label', () => {
    const c = attach();
    c.setSpaceState('sp-pretzel-post', { selected: true });
    expect(calls('setFeatureState').some((x) => (x.args[0] as { source: string }).source === LABEL_SOURCE_ID)).toBe(true);
  });

  it('removes layers, sources and images on destroy', () => {
    const c = attach();
    c.destroy();
    for (const id of Object.values(LABEL_LAYER_IDS)) expect(map.layers.has(id)).toBe(false);
    expect(map.sources.has(LABEL_SOURCE_ID)).toBe(false);
    expect(map.images.size).toBe(0);
  });
});

describe('setHere and markers on the controller', () => {
  const at = { position: venue.space('sp-aldermoor-fenwick')!.center, levelId: 'level-l1' };

  it('adds a floor-aligned, named, always-visible marker and replaces it on the next call', () => {
    const c = attach();
    c.setHere(at);
    const marker = FakeMarker.instances.at(-1);
    expect(marker?.options.pitchAlignment).toBe('map');
    const element = marker?.getElement() as HTMLElement;
    expect(element.getAttribute('aria-label')).toBe('You are here');
    expect(element.querySelector('.wf-here-ring')).not.toBeNull();
    c.setHere(at, { label: 'Vous êtes ici' });
    expect(marker?.added).toBe(false);
    expect(FakeMarker.instances.at(-1)?.getElement().getAttribute('aria-label')).toBe('Vous êtes ici');
    c.setHere(null);
    expect(FakeMarker.instances.at(-1)?.added).toBe(false);
  });

  it('keeps labels clear of the always-visible marker through the blocker source', () => {
    const c = attach();
    c.setHere(at);
    expect(JSON.stringify(map.data.at(-1))).toContain(String(at.position[0]).slice(0, 8));
    c.setHere(null);
    expect(JSON.stringify(map.data.at(-1))).not.toContain('Feature"');
  });

  it('hides a marker on another level and shows it again on its own', () => {
    const c = attach();
    const element = document.createElement('div');
    c.addMarker({ at, element });
    c.setLevel('level-l2');
    expect(element.style.display).toBe('none');
    c.setLevel('level-l1');
    expect(element.style.display).toBe('');
  });

  it('writes the marker colours as CSS variables on the markers\' parent and updates them on a theme change', () => {
    const host = document.createElement('div');
    map.canvas.parentElement = host;
    const c = attach();
    const before = host.style.getPropertyValue('--wf-here');
    expect(before).not.toBe('');
    c.setTheme(darkTheme);
    expect(host.style.getPropertyValue('--wf-here')).toBe(darkTheme.color.marker.here);
    expect(before).not.toBe(darkTheme.color.marker.here);
  });

  it('removes its markers on destroy', () => {
    const c = attach();
    c.setHere(at);
    c.destroy();
    expect(map.listenerCount()).toBe(0);
    expect(FakeMarker.instances.every((m) => !m.added)).toBe(true);
  });
});
