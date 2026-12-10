import type { LevelId, LngLat, Route, Venue } from '@wayfind-sdk/core';
import { CONNECTOR_LAYER_IDS } from '../connectors/layers.js';
import { buildRoutePlan } from '../route/geometry.js';
import { ROUTE_LAYER_IDS } from '../route/layers.js';
import { levelOffsets } from '../floors/stacked.js';
import { lightTheme } from '../theme/index.js';
import type { WayfindTheme } from '../theme/types.js';
import { escalatorMesh, escalatorRamps } from './EscalatorMesh.js';
import type { Mesh } from 'three';
import { localFrame } from './mercator.js';
import type { LocalFrame } from './mercator.js';
import { RouteTube, routePath } from './RouteTube.js';
import { ThreeLayer } from './ThreeLayer.js';
import type { RendererFactory, ThreeMapLike } from './ThreeLayer.js';

/** The map calls the layer needs beyond `ThreeMapLike`. A real `maplibre-gl` Map has all of them. */
export interface ThreeMapHost extends ThreeMapLike {
  addLayer(layer: unknown, beforeId?: string): unknown;
  removeLayer(id: string): unknown;
  getLayer(id: string): unknown;
  setLayoutProperty(layerId: string, name: string, value: unknown): unknown;
}

export interface EnableThreeOptions {
  /** Draw the route as a tube and hide the native route layers while enabled. Default true. */
  route?: boolean;
  /** Draw escalators as sloped ramps and hide the native connector forms while enabled. Default true. */
  connectors?: boolean;
  theme?: WayfindTheme;
  /** Where the local frame is anchored. Default: the first position drawn. */
  origin?: LngLat;
  /** Insert the layer below this layer id. Default: on top. */
  beforeId?: string;
  /** Replace the three.js renderer, for tests. */
  createRenderer?: RendererFactory;
}

export interface ThreeRouteOptions {
  /** Walked fraction of the route, 0..1. Default 0. */
  progress?: number;
  /** Metres from the ground to each level's floor. Default 0 for every level. */
  offsetOf?: (levelId: LevelId) => number;
}

export interface ThreeConnectorOptions {
  /** Draw stacked: each ramp rises to the next level's floor. Default false. */
  stacked?: boolean;
}

export interface ThreeHandle {
  /** The route as a tube. Replaces any route set before. */
  setRoute(routes: Route | readonly Route[], options?: ThreeRouteOptions): void;
  /** Moves the walked/remaining boundary: one uniform write, nothing rebuilt. */
  setProgress(fraction: number): void;
  clearRoute(): void;
  /** Escalator ramps for every escalator of the venue. */
  setConnectors(venue: Venue, options?: ThreeConnectorOptions): void;
  setTheme(theme: WayfindTheme): void;
  /** Removes the layer and shows the native layers again. */
  dispose(): void;
}

const NATIVE_ROUTE = Object.values(ROUTE_LAYER_IDS);
const NATIVE_CONNECTOR = [CONNECTOR_LAYER_IDS.form];
const ROUTE_LIFT_M = 0.4;
const RAMP_THICKNESS_M = 0.3;

function setVisibility(map: ThreeMapHost, ids: readonly string[], visible: boolean): void {
  for (const id of ids) {
    if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', visible ? 'visible' : 'none');
  }
}

/**
 * Turns on the optional three.js layer. Experimental. It adds a custom layer that shares the map's depth buffer and hides the
 * native route and connector forms it replaces; `dispose` puts everything back. Needs `three`, a peer dependency of this entry only.
 */
export function enableThree(map: ThreeMapHost, options: EnableThreeOptions = {}): ThreeHandle {
  const wantRoute = options.route ?? true;
  const wantConnectors = options.connectors ?? true;
  let theme = options.theme ?? lightTheme;
  let layer: ThreeLayer | null = null;
  let frame: LocalFrame | null = options.origin ? localFrame(options.origin) : null;
  let tube: RouteTube | null = null;
  let ramps: Mesh[] = [];
  const hidden: string[] = [];

  const ensureLayer = (at: LngLat): ThreeLayer => {
    frame ??= localFrame(at);
    if (!layer) {
      layer = new ThreeLayer(frame, options.createRenderer);
      map.addLayer(layer, options.beforeId);
    }
    return layer;
  };
  const hide = (ids: readonly string[]): void => {
    setVisibility(map, ids, false);
    hidden.push(...ids);
  };
  const clearRoute = (): void => {
    if (!tube) return;
    layer?.remove(tube.mesh);
    tube.dispose();
    tube = null;
  };
  const clearRamps = (): void => {
    for (const ramp of ramps) {
      layer?.remove(ramp);
      ramp.geometry.dispose();
      (ramp.material as { dispose(): void }).dispose();
    }
    ramps = [];
  };

  return {
    setRoute(routes, routeOptions = {}) {
      if (!wantRoute) return;
      const plan = buildRoutePlan(routes, theme.route.cornerRadiusM);
      const first = plan.segments[0]?.coordinates[0];
      if (!first) return;
      const target = ensureLayer(first);
      const offsetOf = routeOptions.offsetOf ?? (() => 0);
      const path = routePath(plan, frame as LocalFrame, offsetOf, ROUTE_LIFT_M);
      clearRoute();
      if (path.length < 2) return;
      hide(NATIVE_ROUTE);
      tube = new RouteTube(path, { walked: theme.color.route.walked, remaining: theme.color.route.line });
      tube.setProgress(routeOptions.progress ?? 0);
      target.add(tube.mesh);
    },
    setProgress(fraction) {
      tube?.setProgress(fraction);
      layer?.invalidate();
    },
    clearRoute() {
      clearRoute();
      setVisibility(map, NATIVE_ROUTE, true);
    },
    setConnectors(venue, connectorOptions = {}) {
      if (!wantConnectors) return;
      const stacked = connectorOptions.stacked ?? false;
      const offsets = levelOffsets(venue, stacked ? 'stacked' : 'single', theme.elevation.floorSpacing);
      const anchor = venue.connectors.flatMap((connector) => connector.nodeIds).map((id) => venue.get(id)).find((node) => node?.kind === 'node');
      if (anchor?.kind !== 'node') return;
      const target = ensureLayer(anchor.position);
      clearRamps();
      const found = escalatorRamps({
        venue,
        frame: frame as LocalFrame,
        offsetOf: (id) => offsets.get(id) ?? 0,
        stacked,
        widthM: theme.elevation.connectorWidthM,
        thicknessM: RAMP_THICKNESS_M,
        riseM: theme.elevation.connectorHeight,
        colour: theme.color.connector.escalator,
      });
      ramps = found.map((ramp) => escalatorMesh(ramp, theme.color.connector.escalator));
      for (const mesh of ramps) target.add(mesh);
      if (ramps.length > 0) hide(NATIVE_CONNECTOR);
    },
    setTheme(next) {
      theme = next;
      tube?.setColours(next.color.route.walked, next.color.route.line);
      layer?.invalidate();
    },
    dispose() {
      clearRoute();
      clearRamps();
      if (layer && map.getLayer(layer.id)) map.removeLayer(layer.id);
      layer = null;
      setVisibility(map, hidden, true);
      hidden.length = 0;
    },
  };
}
