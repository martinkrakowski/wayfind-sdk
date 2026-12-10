// @vitest-environment jsdom
import { createLocalRouter, parseVenue } from '@wayfind-sdk/core';
import type { Route } from '@wayfind-sdk/core';
import { harbourMall, harbourMallIds as ids } from '@wayfind-sdk/fixtures';
import { FakeMap, FakeMarker } from '@wayfind-sdk/maplibre/testing';
import { ROUTE_LAYER_IDS, ROUTE_SOURCE_ID } from '@wayfind-sdk/maplibre';
import { act, render } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { WayfindProvider } from '../src/context.js';
import { RouteLayer } from '../src/route-layer.js';
import type { RouteLayerProps } from '../src/route-layer.js';
import { VenueMapView } from '../src/venue-map-view.js';

const venue = parseVenue(harbourMall);
const router = createLocalRouter(venue);
const okRoute = (destination: string): Route => {
  const result = router.routeSync({ origin: ids.westEntrance!, destination });
  if (!result.ok) throw new Error(result.message);
  return result.route;
};
const route = okRoute(ids.copperKettle!);
const otherRoute = okRoute(ids.pixelArcade!);

class TestMap extends FakeMap {
  data: unknown[] = [];
  override getSource(id: string): unknown {
    return this.sources.has(id) ? { setData: (d: unknown) => this.data.push(d) } : undefined;
  }
  remove(): void {}
}

let map: TestMap;
const createMap = () => map;
const count = (method: string) => map.calls.filter((c) => c.method === method).length;

function tree(props: RouteLayerProps) {
  return (
    <WayfindProvider venue={venue}>
      <VenueMapView createMap={createMap} Marker={FakeMarker}>
        <RouteLayer {...props} />
      </VenueMapView>
    </WayfindProvider>
  );
}

beforeEach(() => {
  map = new TestMap();
  FakeMarker.reset();
});

describe('RouteLayer', () => {
  it('sets route and progress and cleans up on unmount', () => {
    const { rerender, unmount } = render(tree({ route }));
    act(() => map.fire('load'));
    expect(map.sources.has(ROUTE_SOURCE_ID)).toBe(true);
    expect(JSON.stringify(map.data[0])).not.toContain('walked');
    const before = map.data.length;
    rerender(tree({ route, progressM: 12 }));
    expect(map.data.length).toBeGreaterThan(before);
    expect(JSON.stringify(map.data.at(-1))).toContain('walked');
    unmount();
    expect(map.sources.has(ROUTE_SOURCE_ID)).toBe(false);
    for (const id of Object.values(ROUTE_LAYER_IDS)) expect(map.layers.has(id)).toBe(false);
  });

  it('fit calls fitBounds when the route changes', () => {
    const { rerender } = render(tree({ route, fit: true }));
    act(() => map.fire('load'));
    expect(count('fitBounds')).toBe(1);
    rerender(tree({ route, fit: true, progressM: 5 }));
    expect(count('fitBounds')).toBe(1);
    rerender(tree({ route: otherRoute, fit: true }));
    expect(count('fitBounds')).toBe(2);
  });

  it('does not fit when fit is not set', () => {
    render(tree({ route }));
    act(() => map.fire('load'));
    expect(count('fitBounds')).toBe(0);
  });
});
