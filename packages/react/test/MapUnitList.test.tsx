// @vitest-environment jsdom
import { parseVenue } from '@wayfind-sdk/core';
import { GREENFIELD_COMMONS_BEARING, GREENFIELD_COMMONS_ORIGIN, greenfieldCommons, localToLngLat } from '@wayfind-sdk/fixtures';
import { FakeMarker } from '@wayfind-sdk/maplibre/testing';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LoadedMap } from './test-map.js';
import { WayfindProvider } from '../src/context.js';
import { MapUnitList } from '../src/map-unit-list.js';
import { VenueMapView } from '../src/venue-map-view.js';
import type { VenueMapViewProps } from '../src/venue-map-view.js';
import type { VenueMapController } from '@wayfind-sdk/maplibre';

const venue = parseVenue(greenfieldCommons);

let map: LoadedMap;
const createMap: VenueMapViewProps['createMap'] = () => map;

function mount(onSelect?: VenueMapViewProps['onSelect'], visible = false, onReady?: VenueMapViewProps['onReady']) {
  return render(
    <WayfindProvider venue={venue}>
      <VenueMapView createMap={createMap} Marker={FakeMarker} cartography {...(onSelect ? { onSelect } : {})} {...(onReady ? { onReady } : {})} attachOptions={{ reducedMotion: true }}>
        <MapUnitList visible={visible} />
      </VenueMapView>
    </WayfindProvider>,
  );
}

beforeEach(() => {
  map = new LoadedMap();
  FakeMarker.reset();
});
afterEach(cleanup);

describe('MapUnitList', () => {
  it('lists the named units in view as buttons, in a labelled list', () => {
    mount();
    const list = screen.getByRole('list', { name: 'Places on this floor' });
    const buttons = list.querySelectorAll('button');
    expect(buttons.length).toBeGreaterThan(5);
    const names = [...buttons].map((button) => button.textContent ?? '');
    expect(names).toEqual(names.toSorted((a, b) => a.localeCompare(b)));
  });

  it('is visually hidden by default and shown when asked', () => {
    const hidden = mount();
    expect(hidden.container.querySelector('ul')?.className).toContain('wf-sr-only');
    hidden.unmount();
    const shown = mount(undefined, true);
    expect(shown.container.querySelector('ul')?.className ?? '').not.toContain('wf-sr-only');
  });

  it('follows the viewport: units that leave the view leave the list', () => {
    mount();
    const before = screen.getAllByRole('button').length;
    // The west half of the venue's footprint (the venue is rotated onto its site, so find its centre).
    const [centreLng] = localToLngLat(GREENFIELD_COMMONS_ORIGIN, 90, 45, GREENFIELD_COMMONS_BEARING);
    map.inView = ([lng]) => lng < centreLng;
    act(() => map.fire('moveend'));
    expect(screen.queryAllByRole('button').length).toBeLessThan(before);
  });

  it('pressing a button selects the unit, reports it, and shows it as pressed; pressing again clears it', () => {
    const onSelect = vi.fn();
    mount(onSelect);
    const button = screen.getAllByRole('button')[0];
    if (!button) throw new Error('no buttons');
    fireEvent.click(button);
    expect(onSelect).toHaveBeenCalledWith(expect.objectContaining({ unitId: expect.any(String) }));
    expect(button.getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(button);
    expect(onSelect).toHaveBeenLastCalledWith({ unitId: null });
    expect(button.getAttribute('aria-pressed')).toBe('false');
  });

  it('focusing a button rings the unit on the map and blurring removes the ring', () => {
    mount();
    const setData = vi.fn();
    Object.assign(map.sources.get('wf-focus') as object, { setData });
    const button = screen.getAllByRole('button')[0];
    if (!button) throw new Error('no buttons');
    const lastFeatures = (): unknown[] => {
      const [data] = setData.mock.lastCall ?? [];
      return (data as { features: unknown[] }).features;
    };
    fireEvent.focus(button);
    expect(lastFeatures().length).toBeGreaterThan(0);
    fireEvent.blur(button);
    expect(lastFeatures()).toEqual([]);
  });

  it('a floor change moves focus to the new first button instead of dropping it', () => {
    let controller: VenueMapController | null = null;
    mount(undefined, false, (ready) => {
      controller = ready;
    });
    const button = screen.getAllByRole('button')[0];
    if (!button) throw new Error('no buttons');
    act(() => button.focus());
    expect(document.activeElement).toBe(button);
    const other = venue.levels.find((level) => level.id !== venue.defaultLevelId);
    if (!other || !controller) throw new Error('fixture needs two levels and a controller');
    act(() => (controller as VenueMapController).setLevel(other.id));
    const active = document.activeElement;
    expect(active?.tagName).toBe('BUTTON');
    expect(active?.closest('ul')).not.toBeNull();
  });

  it('a unit out of view is panned to when it gets focus', () => {
    mount();
    const button = screen.getAllByRole('button')[0];
    if (!button) throw new Error('no buttons');
    map.inView = () => false;
    fireEvent.focus(button);
    expect(map.calls.some((call) => call.method === 'easeTo')).toBe(true);
  });
});
