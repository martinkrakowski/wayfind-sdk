import * as maplibregl from 'maplibre-gl';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import { parseVenue } from '@wayfind-sdk/core';
import type { Venue } from '@wayfind-sdk/core';
import { GREENFIELD_COMMONS_ORIGIN, greenfieldCommons, localToLngLat } from '@wayfind-sdk/fixtures';
import { attachVenue, BLANK_STYLE, cartographyMapOptions } from '@wayfind-sdk/maplibre';
import type { MarkerConstructor, ThemeInput, VenueMapController } from '@wayfind-sdk/maplibre';
import { findScene, SCENES } from './scenes.js';
import type { Scene } from './scenes.js';
import { buildSwatchVenue } from './swatch.js';

export interface HarnessApi {
  /** Resolves after the map is idle and fonts are ready. */
  ready(): Promise<void>;
  /** Jump to a scene with no animation, then wait for idle. */
  applyScene(id: string): Promise<void>;
  setTheme(theme: ThemeInput): Promise<void>;
  map: maplibregl.Map;
  controller: VenueMapController;
  venue: Venue;
  /** RGBA of one CSS pixel of the map canvas. Needs the harness's preserved drawing buffer. */
  sample(x: number, y: number): [number, number, number, number];
  scenes: typeof SCENES;
}

declare global {
  interface Window {
    __wayfind?: HarnessApi;
  }
}

maplibregl.setWorkerUrl(workerUrl);

function lngLat(x: number, y: number): [number, number] {
  const [lng, lat] = localToLngLat(GREENFIELD_COMMONS_ORIGIN, x, y);
  return [lng, lat];
}

const VENUES: Record<Scene['venue'], () => Venue> = {
  greenfield: () => parseVenue(greenfieldCommons),
  swatch: buildSwatchVenue,
};

function waitForIdle(map: maplibregl.Map): Promise<void> {
  return new Promise((resolve) => {
    map.once('idle', () => resolve());
    map.triggerRepaint();
  });
}

function createMap(container: HTMLElement, pixelRatio: number): maplibregl.Map {
  const options = cartographyMapOptions();
  return new maplibregl.Map({
    container,
    style: BLANK_STYLE as maplibregl.StyleSpecification,
    center: lngLat(90, 45),
    zoom: 18,
    maxPitch: options.maxPitch,
    // Determinism: no fades, a fixed pixel ratio, no network, and a canvas that can be read back.
    fadeDuration: 0,
    pixelRatio,
    attributionControl: false,
    canvasContextAttributes: { ...options.canvasContextAttributes, preserveDrawingBuffer: true },
  });
}

/** Mount the deterministic scene harness: `?harness=1&scene=G02&theme=dark`. */
export async function mountHarness(root: HTMLElement, params: URLSearchParams): Promise<HarnessApi> {
  root.style.cssText = 'position:fixed;inset:0';
  const map = createMap(root, Number(params.get('dpr') ?? 1));
  await new Promise<void>((resolve) => map.once('load', () => resolve()));

  let venue = VENUES.greenfield();
  let venueKind: Scene['venue'] = 'greenfield';
  let theme: ThemeInput = (params.get('theme') as ThemeInput | null) ?? 'light';
  let controller = attachVenue(map, venue, { Marker: maplibregl.Marker as unknown as MarkerConstructor, cartography: { theme }, hover: false });

  const api: HarnessApi = {
    ready: async () => {
      await document.fonts.ready;
      await waitForIdle(map);
    },
    async applyScene(id) {
      const scene = findScene(id);
      if (scene.venue !== venueKind) {
        controller.destroy();
        venue = VENUES[scene.venue]();
        venueKind = scene.venue;
        controller = attachVenue(map, venue, { Marker: maplibregl.Marker as unknown as MarkerConstructor, cartography: { theme }, hover: false });
        api.controller = controller;
        api.venue = venue;
      }
      if (scene.levelId !== undefined) controller.setLevel(scene.levelId);
      const { centre, zoom, bearing, pitch } = scene.camera;
      map.jumpTo({ center: lngLat(centre[0], centre[1]), zoom, bearing, pitch });
      await api.ready();
    },
    async setTheme(next) {
      theme = next;
      controller.setTheme(next);
      await api.ready();
    },
    map,
    controller,
    venue,
    sample(x, y) {
      const canvas = map.getCanvas();
      const copy = document.createElement('canvas');
      copy.width = canvas.width;
      copy.height = canvas.height;
      const context = copy.getContext('2d');
      if (!context) throw new Error('No 2D context');
      context.drawImage(canvas, 0, 0);
      const ratio = canvas.width / canvas.clientWidth;
      const [r = 0, g = 0, b = 0, a = 0] = context.getImageData(Math.round(x * ratio), Math.round(y * ratio), 1, 1).data;
      return [r, g, b, a];
    },
    scenes: SCENES,
  };
  window.__wayfind = api;
  const sceneId = params.get('scene');
  if (sceneId) await api.applyScene(sceneId);
  else await api.ready();
  document.documentElement.dataset.wayfindReady = 'true';
  return api;
}
