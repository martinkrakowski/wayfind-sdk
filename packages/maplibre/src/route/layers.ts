import type { LevelId } from '@wayfind-sdk/core';
import type { WayfindTheme } from '../theme/types.js';
import { ROUTE_CHEVRON_MIN_ZOOM } from '../style/lod.js';
import { CHEVRON_BOX_PX, CHEVRON_IMAGE_ID } from './chevron.js';

export const ROUTE_SOURCE_IDS = { line: 'wf-route', remaining: 'wf-route-remaining' } as const;
export const ROUTE_LAYER_IDS = {
  glow: 'wf-route-glow',
  casing: 'wf-route-casing',
  solid: 'wf-route-solid',
  line: 'wf-route-line',
  sheen: 'wf-route-sheen',
  chevrons: 'wf-route-chevrons',
  xray: 'wf-route-xray',
} as const;
export type RouteLayerKey = keyof typeof ROUTE_LAYER_IDS;

/** What the route's layers depend on besides the theme. */
export interface RouteLookState {
  levelId: LevelId;
  /** The segment that holds the progress boundary. */
  activeSegment: number;
  /** Progress through the active segment, 0..1. */
  activeFraction: number;
  showWalked: boolean;
  /** Where the sheen band is along each remaining segment, 0..1; negative when the sheen is off. */
  sheenAt: number;
  showChevrons: boolean;
}

type Paint = Record<string, unknown>;
type Stops = WayfindTheme['route']['widthStops'];

/** `line-width` that follows the theme's zoom stops, widened by `extraPx` and scaled by `scale`. */
function widthByZoom(stops: Stops, extraPx: number, scale: number): unknown {
  const flat = stops.flatMap(([zoom, px]) => [zoom, px * scale + extraPx]);
  return ['interpolate', ['linear'], ['zoom'], ...flat];
}

/** Walked colour before the boundary, remaining colour after it. A boundary of 1 or more means everything is walked. */
export function progressGradient(walked: string, remaining: string, fraction: number): unknown {
  return ['step', ['line-progress'], walked, fraction >= 1 ? 2 : fraction, remaining];
}

/** A soft highlight band centred on `at`, transparent elsewhere. */
export function sheenGradient(color: string, at: number): unknown {
  const width = 0.08;
  const clear = 'rgba(255,255,255,0)';
  const stops: Array<[number, string]> = [
    [0, clear],
    [at - width, clear],
    [at, color],
    [at + width, clear],
    [1, clear],
  ];
  let previous = -1;
  const flat: Array<number | string> = [];
  for (const [position, value] of stops) {
    if (position <= previous || position > 1) continue;
    previous = position;
    flat.push(position, value);
  }
  return ['interpolate', ['linear'], ['line-progress'], ...flat];
}

/** Segments before the active one are walked; this colours them with one expression. */
function bySegment(active: number, walked: string, remaining: string, showWalked: boolean): unknown {
  return showWalked ? ['case', ['<', ['get', 'seg'], active], walked, remaining] : remaining;
}

/** Every themed paint value by layer. `setTheme` and every progress step replay this; the builder reads it too. */
export function routePaint(theme: WayfindTheme, look: RouteLookState): Record<RouteLayerKey, Paint> {
  const { route } = theme.color;
  const { widthStops, casingPx } = theme.route;
  const { activeSegment, showWalked } = look;
  return {
    glow: { 'line-color': route.glow, 'line-width': widthByZoom(widthStops, 0, 2.6), 'line-blur': 6, 'line-opacity': 0.35 },
    casing: {
      'line-color': bySegment(activeSegment, route.walkedCasing, route.casing, showWalked),
      'line-width': widthByZoom(widthStops, casingPx * 2, 1),
    },
    solid: { 'line-color': bySegment(activeSegment, route.walked, route.line, showWalked), 'line-width': widthByZoom(widthStops, 0, 1) },
    line: {
      'line-gradient': progressGradient(showWalked ? route.walked : route.line, route.line, look.activeFraction),
      'line-width': widthByZoom(widthStops, 0, 1),
    },
    sheen: {
      'line-gradient': sheenGradient(route.chevron, look.sheenAt),
      'line-width': widthByZoom(widthStops, 0, 0.6),
      'line-opacity': look.sheenAt < 0 ? 0 : 0.7,
    },
    chevrons: { 'line-pattern': CHEVRON_IMAGE_ID, 'line-width': CHEVRON_BOX_PX, 'line-opacity': look.showChevrons ? 1 : 0 },
    xray: { 'line-color': route.line, 'line-width': widthByZoom(widthStops, 0, 1), 'line-layer-opacity': theme.opacity.xray },
  };
}

const levelIs = (levelId: LevelId): unknown[] => ['==', ['get', 'levelId'], levelId];

/** Layer filters by layer: the shown level, and for the split layers the active segment. */
export function routeFilters(look: RouteLookState): Record<RouteLayerKey, unknown> {
  const level = levelIs(look.levelId);
  const seg = ['get', 'seg'];
  return {
    glow: level,
    casing: level,
    solid: ['all', level, ['!=', seg, look.activeSegment]],
    line: ['all', level, ['==', seg, look.activeSegment]],
    sheen: ['all', level, ['>=', seg, look.activeSegment]],
    chevrons: level,
    xray: level,
  };
}

const LAYOUT = { 'line-cap': 'round', 'line-join': 'round' };

type LayerSpec = { id: string } & Record<string, unknown>;

/**
 * The route's layers, bottom to top, in the two reserved slots: `under` goes into `slot:route-under` (below the
 * extrusions, where blocks in front hide it) and `over` into `slot:route-over` (the x-ray copy, which follows the
 * remaining part only: it reads the same source as the chevrons, so it never tints the walked colour). The order inside a
 * slot is decided here; `layerOrder()` only decides where the slots sit.
 */
export function buildRouteLayers(theme: WayfindTheme, look: RouteLookState, options: { chevrons: boolean }): { under: LayerSpec[]; over: LayerSpec[] } {
  const paint = routePaint(theme, look);
  const filter = routeFilters(look);
  const { line, remaining } = ROUTE_SOURCE_IDS;
  const make = (key: RouteLayerKey, source: string, extra: Record<string, unknown> = {}): LayerSpec => ({
    id: ROUTE_LAYER_IDS[key],
    type: 'line',
    source,
    filter: filter[key],
    layout: LAYOUT,
    paint: paint[key],
    ...extra,
  });
  const under = [make('glow', line), make('casing', line), make('solid', line), make('line', line), make('sheen', line)];
  if (options.chevrons) under.push(make('chevrons', remaining, { minzoom: ROUTE_CHEVRON_MIN_ZOOM }));
  return { under, over: [make('xray', remaining)] };
}
