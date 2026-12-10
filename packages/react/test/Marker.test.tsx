// @vitest-environment jsdom
import { parseVenue } from '@wayfind-sdk/core';
import type { VenuePoint } from '@wayfind-sdk/core';
import { harbourMall } from '@wayfind-sdk/fixtures';
import { FakeMap, FakeMarker } from '@wayfind-sdk/maplibre/testing';
import { act, fireEvent, render } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { WayfindProvider } from '../src/context.js';
import { Marker } from '../src/marker.js';
import type { MarkerProps } from '../src/marker.js';
import { VenueMapView } from '../src/venue-map-view.js';

const venue = parseVenue(harbourMall);
const level = venue.defaultLevelId;
const here: VenuePoint = { position: [venue.bounds()[0], venue.bounds()[1]], levelId: level };

class TestMap extends FakeMap {
  remove(): void {}
}
let map: TestMap;

function tree(props: Partial<MarkerProps> = {}, content = 'Pin') {
  return (
    <WayfindProvider venue={venue}>
      <VenueMapView createMap={() => map} Marker={FakeMarker}>
        <Marker at={here} {...props}>
          <span>{content}</span>
        </Marker>
      </VenueMapView>
    </WayfindProvider>
  );
}

beforeEach(() => {
  map = new TestMap();
  FakeMarker.reset();
});

describe('Marker', () => {
  it('portals its children into a managed marker element', () => {
    render(tree());
    act(() => map.fire('load'));
    expect(FakeMarker.instances).toHaveLength(1);
    const element = FakeMarker.instances[0]?.getElement();
    expect(element?.textContent).toBe('Pin');
    expect(element?.classList.contains('wf-marker')).toBe(true);
  });

  it('passes rank, label and flat through and becomes a button with onActivate', () => {
    const onActivate = vi.fn();
    render(tree({ rank: 'always', flat: true, label: 'Pharmacy', onActivate }));
    act(() => map.fire('load'));
    const marker = FakeMarker.instances[0];
    expect(marker?.options.pitchAlignment).toBe('map');
    const element = marker?.getElement() as HTMLElement;
    expect(element.getAttribute('aria-label')).toBe('Pharmacy');
    expect(element.getAttribute('role')).toBe('button');
    fireEvent.keyDown(element, { key: 'Enter' });
    fireEvent.keyDown(element, { key: ' ' });
    fireEvent.click(element);
    expect(onActivate).toHaveBeenCalledTimes(3);
  });

  it('moves in place when `at` changes and removes on unmount', () => {
    const { rerender, unmount } = render(tree());
    act(() => map.fire('load'));
    const marker = FakeMarker.instances[0];
    rerender(tree({ at: { position: [1, 2], levelId: level } }, 'Pin'));
    expect(FakeMarker.instances).toHaveLength(1);
    expect(marker?.lngLat).toEqual([1, 2]);
    unmount();
    expect(marker?.added).toBe(false);
  });

  it('renders nothing before the map is ready', () => {
    render(tree());
    expect(FakeMarker.instances).toHaveLength(0);
  });
});
