import type { LevelId, Route } from '@wayfind-sdk/core';
import { routeToFeatureCollection } from './route-features.js';
import type { MapLike, RouteOverlayOptions, VenueMapController, VenueTheme } from './types.js';

export const ROUTE_SOURCE_ID = 'wayfind-route' as const;
export const ROUTE_LAYER_IDS = {
  casing: 'wayfind-route-casing',
  line: 'wayfind-route-line',
  walked: 'wayfind-route-walked',
  points: 'wayfind-route-points',
} as const;

export interface RouteOverlay {
  setRoute(route: Route | null): void;
  setProgress(offsetM: number | null): void;
  destroy(): void;
}

interface GeoJsonSourceLike {
  setData(data: GeoJSON.FeatureCollection): unknown;
}

const EMPTY: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: [] };

function levelIs(levelId: LevelId): unknown[] {
  return ['==', ['get', 'levelId'], levelId];
}

function isLine(): unknown[] {
  return ['==', ['geometry-type'], 'LineString'];
}

function stateIs(state: string): unknown[] {
  return ['==', ['get', 'state'], state];
}

interface Filters {
  casing: unknown;
  line: unknown;
  walked: unknown;
  points: unknown;
}

function buildFilters(levelId: LevelId, roles: string[]): Filters {
  return {
    casing: ['all', isLine(), levelIs(levelId)],
    line: ['all', isLine(), levelIs(levelId), stateIs('remaining')],
    walked: ['all', isLine(), levelIs(levelId), stateIs('walked')],
    points: ['all', ['==', ['geometry-type'], 'Point'], levelIs(levelId), ['in', ['get', 'role'], ['literal', roles]]],
  };
}

function lineLayout(): Record<string, unknown> {
  return { 'line-cap': 'round', 'line-join': 'round' };
}

function buildLayers(controller: VenueMapController, filters: Filters): unknown[] {
  const { theme } = controller;
  const base = { type: 'line', source: ROUTE_SOURCE_ID, layout: lineLayout() };
  return [
    {
      ...base,
      id: ROUTE_LAYER_IDS.casing,
      filter: filters.casing,
      paint: { 'line-color': theme.routeCasingColor, 'line-width': theme.routeWidthPx + 4 },
    },
    {
      ...base,
      id: ROUTE_LAYER_IDS.line,
      filter: filters.line,
      paint: { 'line-color': theme.routeColor, 'line-width': theme.routeWidthPx },
    },
    {
      ...base,
      id: ROUTE_LAYER_IDS.walked,
      filter: filters.walked,
      paint: { 'line-color': theme.routeWalkedColor, 'line-width': theme.routeWidthPx },
    },
    {
      id: ROUTE_LAYER_IDS.points,
      type: 'circle',
      source: ROUTE_SOURCE_ID,
      filter: filters.points,
      paint: {
        'circle-radius': ['match', ['get', 'role'], 'destination', theme.routeWidthPx + 2, theme.routeWidthPx],
        'circle-color': ['match', ['get', 'role'], 'destination', theme.routeColor, theme.routeCasingColor],
        'circle-stroke-color': theme.routeColor,
        'circle-stroke-width': 2,
      },
    },
  ];
}

/** Re-colour the route layers after a theme change. Geometry and filters are untouched. */
function applyRouteTheme(map: MapLike, theme: VenueTheme): void {
  const set = (layer: string, name: string, value: unknown): void => void map.setPaintProperty(ROUTE_LAYER_IDS[layer as keyof typeof ROUTE_LAYER_IDS], name, value);
  set('casing', 'line-color', theme.routeCasingColor);
  set('line', 'line-color', theme.routeColor);
  set('walked', 'line-color', theme.routeWalkedColor);
  set('points', 'circle-color', ['match', ['get', 'role'], 'destination', theme.routeColor, theme.routeCasingColor]);
  set('points', 'circle-stroke-color', theme.routeColor);
}

/** Draw a route above the venue layers. Layers show only the controller's current level. */
export function createRouteOverlay(controller: VenueMapController, options: RouteOverlayOptions = {}): RouteOverlay {
  const { map } = controller;
  const roles: string[] = [];
  if (options.showTransfers ?? true) roles.push('transfer');
  if (options.showDestination ?? true) roles.push('destination');

  let route: Route | null = null;
  let progressM: number | null = null;
  let destroyed = false;

  map.addSource(ROUTE_SOURCE_ID, { type: 'geojson', data: EMPTY });
  for (const layer of buildLayers(controller, buildFilters(controller.getLevel(), roles))) map.addLayer(layer);

  const pushData = (): void => {
    const source = map.getSource(ROUTE_SOURCE_ID) as GeoJsonSourceLike | undefined;
    source?.setData(route ? routeToFeatureCollection(route, progressM) : EMPTY);
  };

  const unsubscribe = controller.on('levelchange', ({ levelId }) => {
    const filters = buildFilters(levelId, roles);
    for (const key of Object.keys(ROUTE_LAYER_IDS) as Array<keyof typeof ROUTE_LAYER_IDS>) {
      map.setFilter(ROUTE_LAYER_IDS[key], filters[key]);
    }
  });

  const unsubscribeTheme = controller.on('themechange', () => applyRouteTheme(map, controller.theme));

  return {
    setRoute(next) {
      if (destroyed) return;
      route = next;
      progressM = null;
      pushData();
    },
    setProgress(offsetM) {
      if (destroyed) return;
      progressM = offsetM;
      pushData();
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      unsubscribe();
      unsubscribeTheme();
      for (const id of Object.values(ROUTE_LAYER_IDS)) if (map.getLayer(id)) map.removeLayer(id);
      if (map.getSource(ROUTE_SOURCE_ID)) map.removeSource(ROUTE_SOURCE_ID);
    },
  };
}
