// @vitest-environment jsdom
import { parseVenue } from '@wayfind-sdk/core';
import { harbourMall } from '@wayfind-sdk/fixtures';
import { FakeMarker } from '@wayfind-sdk/maplibre/testing';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { LoadedMap } from './test-map.js';
import { WayfindProvider } from '../src/context.js';
import { MapControls } from '../src/map-controls.js';
import { VenueMapView } from '../src/venue-map-view.js';
import type { VenueMapViewProps } from '../src/venue-map-view.js';

const venue = parseVenue(harbourMall);

let map: LoadedMap;
const createMap: VenueMapViewProps['createMap'] = () => map;
const eases = () => map.calls.filter((call) => call.method === 'easeTo').map((call) => call.args[0] as Record<string, number>);

function mount(props: { rotateStepDeg?: number; messages?: VenueMapViewProps['attachOptions'] } = {}) {
  return render(
    <WayfindProvider venue={venue}>
      <VenueMapView createMap={createMap} Marker={FakeMarker} attachOptions={props.messages ?? {}}>
        <MapControls {...(props.rotateStepDeg === undefined ? {} : { rotateStepDeg: props.rotateStepDeg })} />
      </VenueMapView>
    </WayfindProvider>,
  );
}

beforeEach(() => {
  map = new LoadedMap();
  map.zoom = 17;
  map.bearing = 10;
  map.pitch = 0;
  FakeMarker.reset();
});
afterEach(cleanup);

describe('MapControls', () => {
  it('renders a labelled group of five real buttons', () => {
    mount();
    expect(screen.getByRole('group', { name: 'Map controls' })).toBeTruthy();
    expect(screen.getAllByRole('button').map((button) => button.textContent)).toEqual(['Zoom in', 'Zoom out', 'Rotate map', 'Tilt map', 'Show whole floor']);
  });

  it('zoom buttons move one zoom level', () => {
    mount();
    fireEvent.click(screen.getByRole('button', { name: 'Zoom in' }));
    fireEvent.click(screen.getByRole('button', { name: 'Zoom out' }));
    expect(eases().map((e) => e.zoom)).toEqual([18, 16]);
  });

  it('rotate turns by the step, tilt toggles between flat and tilted', () => {
    mount({ rotateStepDeg: 30 });
    fireEvent.click(screen.getByRole('button', { name: 'Rotate map' }));
    expect(eases()[0]?.bearing).toBe(40);
    fireEvent.click(screen.getByRole('button', { name: 'Tilt map' }));
    expect(eases()[1]?.pitch).toBe(45);
    map.pitch = 45;
    fireEvent.click(screen.getByRole('button', { name: 'Tilt map' }));
    expect(eases()[2]?.pitch).toBe(0);
  });

  it('recentre fits the current floor', () => {
    mount();
    fireEvent.click(screen.getByRole('button', { name: 'Show whole floor' }));
    const fit = map.calls.find((call) => call.method === 'fitBounds');
    expect(fit?.args[0]).toEqual([[expect.any(Number), expect.any(Number)], [expect.any(Number), expect.any(Number)]]);
  });

  it('labels come from the messages passed to the map', () => {
    mount({ messages: { messages: { zoomIn: 'Agrandir' } } });
    expect(screen.getByRole('button', { name: 'Agrandir' })).toBeTruthy();
  });

  it('moves instantly when the visitor prefers reduced motion', () => {
    const original = globalThis.matchMedia;
    globalThis.matchMedia = ((query: string) => ({ matches: query.includes('reduce') })) as unknown as typeof matchMedia;
    try {
      mount();
      fireEvent.click(screen.getByRole('button', { name: 'Zoom in' }));
      expect(eases()[0]?.duration).toBe(0);
    } finally {
      globalThis.matchMedia = original;
    }
  });
});
