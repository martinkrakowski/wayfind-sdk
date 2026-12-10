import type { Map as MapLibreMap } from 'maplibre-gl';
import type { Venue } from '@wayfind-sdk/core';
import type { ThemeInput, VenueMapController } from '@wayfind-sdk/maplibre';

/** The part of `window.__wayfind` the tests use. The full shape lives in examples/mall/src/harness/index.ts. */
interface HarnessApi {
  ready(): Promise<void>;
  applyScene(id: string): Promise<void>;
  setTheme(theme: ThemeInput): Promise<void>;
  map: MapLibreMap;
  controller: VenueMapController;
  venue: Venue;
  sample(x: number, y: number): [number, number, number, number];
}

declare global {
  interface Window {
    __wayfind?: HarnessApi;
  }
}
