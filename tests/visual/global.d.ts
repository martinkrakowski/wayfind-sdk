import type { Map as MapLibreMap } from 'maplibre-gl';
import type { Route, Venue } from '@wayfind-sdk/core';
import type { FloorController } from '@wayfind-sdk/maplibre/floors';
import type { CameraDirector, RouteController, ThemeInput, VenueMapController } from '@wayfind-sdk/maplibre';

/** The part of `window.__wayfind` the tests use. The full shape lives in examples/mall/src/harness/index.ts. */
interface HarnessApi {
  ready(): Promise<void>;
  applyScene(id: string): Promise<void>;
  setTheme(theme: ThemeInput): Promise<void>;
  map: MapLibreMap;
  controller: VenueMapController;
  camera: CameraDirector;
  venue: Venue;
  routeBetween(from: string, to: string): Promise<Route>;
  stepPoints(route: Route): Array<[number, number]>;
  route: RouteController;
  floors: FloorController | null;
  currentRoute: Route | null;
  sample(x: number, y: number): [number, number, number, number];
}

declare global {
  interface Window {
    __wayfind?: HarnessApi;
  }
}
