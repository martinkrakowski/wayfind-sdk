// @vitest-environment jsdom
import { parseVenue } from '@wayfind-sdk/core';
import { harbourMall } from '@wayfind-sdk/fixtures';
import { FakeMap, FakeMarker } from '@wayfind-sdk/maplibre/testing';
import { act, render, screen } from '@testing-library/react';
import { StrictMode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { WayfindProvider } from '../src/context.js';
import { useVenueMap, VenueMapView } from '../src/venue-map-view.js';
import type { VenueMapViewProps } from '../src/venue-map-view.js';

const venue = parseVenue(harbourMall);

class TestMap extends FakeMap {
  isLoaded = false;
  removed = 0;
  loaded(): boolean {
    return this.isLoaded;
  }
  remove(): void {
    this.removed += 1;
  }
}

let maps: TestMap[];
const createMap: VenueMapViewProps['createMap'] = () => {
  const map = new TestMap();
  maps.push(map);
  return map;
};

function view(props: Partial<VenueMapViewProps> = {}, strict = false) {
  const tree = (
    <WayfindProvider venue={venue}>
      <VenueMapView createMap={createMap} Marker={FakeMarker} {...props} />
    </WayfindProvider>
  );
  return strict ? <StrictMode>{tree}</StrictMode> : tree;
}

const live = () => maps.filter((m) => m.removed === 0);
const layerCount = (m: TestMap) => m.layers.size;

beforeEach(() => {
  maps = [];
  FakeMarker.reset();
});

describe('VenueMapView', () => {
  it('attaches after load and calls onReady once', () => {
    const onReady = vi.fn();
    render(view({ onReady }));
    expect(maps).toHaveLength(1);
    expect(layerCount(maps[0]!)).toBe(0);
    expect(onReady).not.toHaveBeenCalled();
    act(() => maps[0]!.fire('load'));
    expect(layerCount(maps[0]!)).toBeGreaterThan(0);
    expect(onReady).toHaveBeenCalledTimes(1);
    act(() => maps[0]!.fire('load'));
    expect(onReady).toHaveBeenCalledTimes(1);
  });

  it('attaches at once when the map is already loaded', () => {
    const onReady = vi.fn();
    const loadedMap: VenueMapViewProps['createMap'] = (c) => {
      const map = createMap(c) as TestMap;
      map.isLoaded = true;
      return map;
    };
    render(view({ onReady, createMap: loadedMap }));
    expect(onReady).toHaveBeenCalledTimes(1);
  });

  it('children render only after the controller exists', () => {
    function Child() {
      const controller = useVenueMap();
      return <span data-testid="child">{controller ? 'ready' : 'none'}</span>;
    }
    render(view({ children: <Child /> }));
    expect(screen.queryByTestId('child')).toBeNull();
    act(() => maps[0]!.fire('load'));
    expect(screen.getByTestId('child').textContent).toBe('ready');
  });

  it('controlled levelId calls setLevel', () => {
    const onLevelChange = vi.fn();
    const { rerender } = render(view({ levelId: 'level-1', onLevelChange }));
    act(() => maps[0]!.fire('load'));
    rerender(view({ levelId: 'level-2', onLevelChange }));
    expect(onLevelChange).toHaveBeenCalledWith('level-2');
    expect(onLevelChange).toHaveBeenCalledTimes(1);
  });

  it('onClick uses the latest callback without re-attaching', () => {
    const first = vi.fn();
    const second = vi.fn();
    const { rerender } = render(view({ onClick: first }));
    act(() => maps[0]!.fire('load'));
    const layers = layerCount(maps[0]!);
    rerender(view({ onClick: second }));
    expect(layerCount(maps[0]!)).toBe(layers);
    expect(maps).toHaveLength(1);
    act(() => maps[0]!.fire('click', { point: { x: 1, y: 1 }, lngLat: { lng: -30, lat: 45 } }));
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledTimes(1);
  });

  it('VenueMapView: attachOptions reach attachVenue', () => {
    render(view({ attachOptions: { hover: false } }));
    act(() => maps[0]!.fire('load'));
    expect(maps[0]!.listeners.has('mousemove')).toBe(false);
  });

  it('VenueMapView: a later attachOptions change does not re-attach', () => {
    const { rerender } = render(view({ attachOptions: { hover: true } }));
    act(() => maps[0]!.fire('load'));
    const layers = layerCount(maps[0]!);
    rerender(view({ attachOptions: { hover: false } }));
    expect(maps).toHaveLength(1);
    expect(layerCount(maps[0]!)).toBe(layers);
    expect(maps[0]!.listeners.has('mousemove')).toBe(true);
  });

  it('unmount destroys the controller and removes the map', () => {
    const { unmount } = render(view());
    act(() => maps[0]!.fire('load'));
    unmount();
    expect(maps[0]!.removed).toBe(1);
    expect(maps[0]!.layers.size).toBe(0);
    expect(maps[0]!.listenerCount()).toBe(0);
  });

  it('strict mode leaves exactly one live map', () => {
    const { unmount } = render(view({}, true));
    for (const map of live()) act(() => map.fire('load'));
    expect(live()).toHaveLength(1);
    expect(layerCount(live()[0]!)).toBeGreaterThan(0);
    unmount();
    expect(live()).toHaveLength(0);
  });
});
