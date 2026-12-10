import * as maplibregl from 'maplibre-gl';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import { buildManeuvers, createLocalRouter, parseVenue } from '@wayfind-sdk/core';
import { buildRenderGeometry, withRenderGeometry } from '@wayfind-sdk/core/render-geometry';
import type { Route, Venue } from '@wayfind-sdk/core';
import { greenfieldCommons, localToLngLat } from '@wayfind-sdk/fixtures';
import { HARNESS_ORIGIN, toHarnessFrame } from './frame.js';
import type { ThreeHandle, ThreeMapHost } from '@wayfind-sdk/maplibre/three';
import { attachCamera, attachVenue, BLANK_STYLE, lightTheme, cartographyMapOptions, createRouteController, destinationMarker, labelFontFaces, stepMarker } from '@wayfind-sdk/maplibre';
import { createFloorController } from '@wayfind-sdk/maplibre/floors';
import type { FloorController } from '@wayfind-sdk/maplibre/floors';
import type { CameraDirector, RouteController } from '@wayfind-sdk/maplibre';
import { createInteraction } from '@wayfind-sdk/maplibre/interaction';
import { createQuality, qualityMapOptions } from '@wayfind-sdk/maplibre/quality';
import type { Quality, QualityOption } from '@wayfind-sdk/maplibre/quality';
import type { MarkerConstructor, MarkerHandle, ThemeInput, VenueMapController } from '@wayfind-sdk/maplibre';
import fontUrl from '../../../../packages/maplibre/fonts/wayfind-sans.woff2?url';
import { findScene, SCENES } from './scenes.js';
import type { Scene } from './scenes.js';
import { buildSwatchVenue } from './swatch.js';

export interface HarnessApi {
  /** Resolves after the map is idle and fonts are ready. */
  ready(): Promise<void>;
  /** Jump to a scene with no animation, then wait for idle. */
  applyScene(id: string): Promise<void>;
  setTheme(theme: ThemeInput): Promise<void>;
  /** Attach a freshly parsed venue to the map and resolve with the milliseconds until its first idle (B2). */
  measureAttach(): Promise<number>;
  map: maplibregl.Map;
  controller: VenueMapController;
  /** The camera director for the current controller; replaced when a scene switches venue. */
  camera: CameraDirector;
  /** The route renderer of the current controller. Reduced motion is forced so every change is immediate. */
  route: RouteController;
  /** The multi-floor view, in scenes that ask for it (`floors`); null otherwise. */
  floors: FloorController | null;
  /** The route the current scene draws, or null. */
  currentRoute: Route | null;
  venue: Venue;
  /** A route between two spaces of the current venue, for framing scenes. */
  routeBetween(from: string, to: string): Promise<Route>;
  /** Position of every manoeuvre of a route, in the order `frameStep` indexes them. */
  stepPoints(route: Route): Array<[number, number]>;
  /** RGBA of one CSS pixel of the map canvas. Needs the harness's preserved drawing buffer. */
  sample(x: number, y: number): [number, number, number, number];
  scenes: typeof SCENES;
  /** The optional three.js layer, when the page was opened with `?three=1`; null otherwise. */
  three: ThreeHandle | null;
  /** The light theme's route colours, for browser checks that look for them in the canvas. */
  routeColours: { line: string; walked: string };
}

declare global {
  interface Window {
    __wayfind?: HarnessApi;
  }
}

maplibregl.setWorkerUrl(workerUrl);

function lngLat(x: number, y: number): [number, number] {
  const [lng, lat] = localToLngLat(HARNESS_ORIGIN, x, y);
  return [lng, lat];
}

/** `?precomputed=1` loads the venue with its render geometry built ahead of time, as `wayfind build-venue` writes it. */
let precomputed = false;
const greenfieldVenue = (): Venue => {
  const venue = parseVenue(toHarnessFrame(greenfieldCommons));
  return precomputed ? parseVenue(withRenderGeometry(venue.source, buildRenderGeometry(venue))) : venue;
};

const VENUES: Record<Scene['venue'], () => Venue> = {
  greenfield: greenfieldVenue,
  swatch: buildSwatchVenue,
};

function waitForIdle(map: maplibregl.Map): Promise<void> {
  return new Promise((resolve) => {
    map.once('idle', () => resolve());
    map.triggerRepaint();
  });
}

function createMap(container: HTMLElement, pixelRatio: number, quality: QualityOption | undefined): maplibregl.Map {
  const options = quality === undefined ? cartographyMapOptions() : qualityMapOptions(quality);
  return new maplibregl.Map({
    container,
    style: { ...(BLANK_STYLE as object), 'font-faces': labelFontFaces(fontUrl) } as maplibregl.StyleSpecification,
    center: lngLat(90, 45),
    zoom: 18,
    maxPitch: options.maxPitch,
    // Determinism: no fades, a fixed pixel ratio, no network, and a canvas that can be read back.
    fadeDuration: 0,
    // `?dpr=` pins the ratio for goldens; otherwise a `?quality=` tier chooses it.
    pixelRatio: quality === undefined ? pixelRatio : qualityMapOptions(quality).pixelRatio,
    attributionControl: false,
    canvasContextAttributes: { ...options.canvasContextAttributes, preserveDrawingBuffer: true },
  });
}

function frameScene(camera: CameraDirector, frame: NonNullable<Scene['frame']>): Promise<void> {
  if (frame.kind === 'unit') return camera.frameUnit(frame.unitId, { animate: false });
  camera.setPadding(frame.padding, { reframe: false });
  return camera.frameVenue({ animate: false });
}

function sceneElement(kind: 'here' | 'step' | 'destination', text: string | undefined): HTMLElement {
  if (kind === 'step') return stepMarker(text ?? '1');
  return destinationMarker();
}

/** Mount the deterministic scene harness: `?harness=1&scene=G02&theme=dark`. */
export async function mountHarness(root: HTMLElement, params: URLSearchParams): Promise<HarnessApi> {
  root.style.cssText = 'position:fixed;inset:0';
  precomputed = params.get('precomputed') === '1';
  const startScene = params.get('scene');
  const quality = (params.get('quality') as QualityOption | null) ?? (startScene ? findScene(startScene).quality : undefined);
  const map = createMap(root, Number(params.get('dpr') ?? 1), quality);
  await new Promise<void>((resolve) => map.once('load', () => resolve()));

  let venue = VENUES.greenfield();
  let venueKind: Scene['venue'] = 'greenfield';
  let labelsOn = false;
  let floorsMode: 'single' | 'stacked' | undefined;
  /** The theme the URL asked for; a scene that fixes its own theme is undone on the next scene. */
  let baseTheme: ThemeInput = (params.get('theme') as ThemeInput | null) ?? 'light';
  let sceneTheme: ThemeInput | undefined;
  let qualityHandle: Quality | null = null;
  const attach = (): VenueMapController => {
    qualityHandle?.dispose();
    const attached = attachVenue(map, venue, { Marker: maplibregl.Marker as unknown as MarkerConstructor, cartography: { theme: baseTheme }, hover: false, labels: labelsOn, interaction: createInteraction, reducedMotion: true });
    qualityHandle = quality === undefined ? null : createQuality(attached, quality);
    return attached;
  };
  // `?three=1` turns on the optional three.js layer. The entry is imported only then, so the default harness never loads it.
  const three: ThreeHandle | null = params.get('three') === '1' ? (await import('@wayfind-sdk/maplibre/three')).enableThree(map as unknown as ThreeMapHost, { connectors: false }) : null;
  let controller = attach();
  let route = createRouteController(controller, { reducedMotion: true });
  let floors: FloorController | null = null;
  const attachFloors = (): FloorController | null => {
    if (!floorsMode) return null;
    const created = createFloorController(controller, { floorMode: floorsMode, motion: (params.get('motion') as 'auto' | 'full' | 'reduced' | null) ?? 'reduced' });
    created.attachRoute(route);
    return created;
  };
  let sceneMarkers: MarkerHandle[] = [];
  let sceneHover: string | undefined;

  const showSceneStates = (scene: Scene): void => {
    if (sceneHover) controller.setSpaceState(sceneHover, { hover: false });
    sceneHover = scene.hover;
    if (sceneHover) controller.setSpaceState(sceneHover, { hover: true });
    controller.select(scene.selected ?? null);
    controller.setFocusedUnit(scene.focus ?? null);
  };

  const showSceneTheme = (scene: Scene): void => {
    const wanted = scene.theme ?? baseTheme;
    if (wanted !== (sceneTheme ?? baseTheme)) controller.setTheme(wanted);
    sceneTheme = scene.theme;
  };

  const placeSceneMarkers = (scene: Scene): void => {
    for (const handle of sceneMarkers) handle.remove();
    sceneMarkers = [];
    controller.setHere(null);
    if (labelsOn) controller.setPinnedLabels(scene.pinned ?? []);
    const levelId = scene.levelId ?? venue.defaultLevelId;
    for (const marker of scene.markers ?? []) {
      const at = { position: lngLat(marker.at[0], marker.at[1]), levelId };
      if (marker.kind === 'here') controller.setHere(at, { label: 'You are here' });
      else sceneMarkers.push(controller.addMarker({ at, element: sceneElement(marker.kind, marker.text), rank: marker.rank ?? 'normal', label: marker.kind }));
    }
  };

  const showSceneRoute = (scene: Scene): void => {
    const wanted = scene.route;
    if (!wanted) {
      route.clearRoute();
      three?.clearRoute();
      api.currentRoute = null;
      return;
    }
    const { origin, destination, via, stepFree, progress } = wanted;
    const result = createLocalRouter(venue).routeSync({ origin, destination, accessible: stepFree === true, ...(via ? { via } : {}) });
    if (!result.ok) throw new Error(`Scene ${scene.id}: ${result.message}`);
    api.currentRoute = result.route;
    route.showRoute(result.route, { progress: progress ?? 0 });
    three?.setRoute(result.route, { progress: progress ?? 0 });
  };

  let camera = attachCamera(controller, { map });

  const api: HarnessApi = {
    ready: async () => {
      await document.fonts.ready;
      await waitForIdle(map);
    },
    async applyScene(id) {
      const scene = findScene(id);
      const wantLabels = scene.labels === true;
      const wantFloors = scene.floors?.mode;
      if (scene.venue !== venueKind || wantLabels !== labelsOn || wantFloors !== floorsMode) {
        floors?.destroy();
        route.destroy();
        controller.destroy();
        venue = VENUES[scene.venue]();
        venueKind = scene.venue;
        labelsOn = wantLabels;
        floorsMode = wantFloors;
        sceneHover = undefined;
        sceneTheme = undefined;
        controller = attach();
        camera.destroy();
        camera = attachCamera(controller, { map });
        route = createRouteController(controller, { reducedMotion: true });
        floors = attachFloors();
        api.controller = controller;
        api.floors = floors;
        api.camera = camera;
        api.route = route;
        api.venue = venue;
      }
      if (scene.levelId !== undefined) await (floors ? floors.setFloor(scene.levelId, { animate: false }) : Promise.resolve(controller.setLevel(scene.levelId)));
      showSceneTheme(scene);
      showSceneStates(scene);
      showSceneRoute(scene);
      placeSceneMarkers(scene);
      const { centre, zoom, bearing, pitch } = scene.camera;
      map.jumpTo({ center: lngLat(centre[0], centre[1]), zoom, bearing, pitch });
      await api.ready();
      if (scene.frame) {
        await frameScene(camera, scene.frame);
        await api.ready();
      }
    },
    async measureAttach() {
      route.destroy();
      camera.destroy();
      controller.destroy();
      venue = VENUES[venueKind]();
      const start = performance.now();
      controller = attach();
      await controller.ready;
      const ms = performance.now() - start;
      camera = attachCamera(controller, { map });
      route = createRouteController(controller, { reducedMotion: true });
      Object.assign(api, { controller, camera, route, venue });
      return ms;
    },
    async setTheme(next) {
      baseTheme = next;
      sceneTheme = undefined;
      controller.setTheme(next);
      await api.ready();
    },
    map,
    controller,
    camera,
    route,
    floors,
    currentRoute: null,
    venue,
    async routeBetween(from, to) {
      const result = await createLocalRouter(venue).route({ origin: from, destination: to });
      if (!result.ok) throw new Error(`No route ${from} to ${to}: ${result.message}`);
      return result.route;
    },
    stepPoints: (route) => route.legs.flatMap((leg) => buildManeuvers(leg, venue).map((m): [number, number] => [m.at.position[0], m.at.position[1]])),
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
    three,
    routeColours: { line: lightTheme.color.route.line, walked: lightTheme.color.route.walked },
  };
  window.__wayfind = api;
  const sceneId = params.get('scene');
  if (sceneId) await api.applyScene(sceneId);
  else await api.ready();
  document.documentElement.dataset.wayfindReady = 'true';
  return api;
}
