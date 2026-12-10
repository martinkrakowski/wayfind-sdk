import { BLANK_STYLE } from '../venue-layers.js';
import { labelFontFaces } from '../labels/font.js';
import type { WayfindTheme } from '../theme/types.js';

/**
 * An optional street-map underlay: OpenFreeMap vector tiles (no API key), restyled muted so the venue stays the focus.
 * It is a style, not a runtime dependency: nothing here imports maplibre-gl, and the main entry never loads it.
 * Tiles are fetched from the network only when a map is created with this style. The default style, BLANK_STYLE, fetches nothing.
 */

/** The attribution OpenFreeMap, OpenMapTiles and OpenStreetMap require. Always carried by the style and by the map options. */
export const BASEMAP_ATTRIBUTION =
  '<a href="https://openfreemap.org" target="_blank" rel="noopener">OpenFreeMap</a> ' +
  '<a href="https://www.openmaptiles.org/" target="_blank" rel="noopener">&copy; OpenMapTiles</a> ' +
  '<a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">&copy; OpenStreetMap contributors</a>';

/** TileJSON of the OpenFreeMap planet tileset. Override with `tilesUrl` to use a self-hosted copy. */
export const BASEMAP_TILES_URL = 'https://tiles.openfreemap.org/planet';

export const BASEMAP_SOURCE_ID = 'wayfind-basemap';
export const BASEMAP_LAYER_PREFIX = 'wayfind-basemap-';

export interface BasemapFade {
  /** Zoom where the basemap starts to fade. */
  readonly fromZoom: number;
  /** Zoom where it is gone. Defaults to `fromZoom + 2`. */
  readonly toZoom?: number;
}

export interface BasemapOptions {
  /** `light` (default) or `dark` palette; both are low-contrast greys. */
  readonly tone?: 'light' | 'dark';
  /** Fade the basemap out between two zooms so indoor detail dominates. Off by default. */
  readonly fade?: BasemapFade;
  /** Overall opacity of the basemap layers, 0 to 1. Default 1. */
  readonly opacity?: number;
  /** The colour the basemap fades to: the theme's background. Defaults to the light or dark theme's own. */
  readonly venueBackground?: string;
  /** URL of `fonts/wayfind-sans.woff2`; becomes the style's `font-faces`. */
  readonly fontUrl?: string;
  /** TileJSON URL, for a self-hosted OpenFreeMap. Attribution is still required and still added. */
  readonly tilesUrl?: string;
}

interface Palette {
  readonly background: string;
  readonly land: string;
  readonly green: string;
  readonly water: string;
  readonly building: string;
  readonly roadCasing: string;
  readonly road: string;
  readonly venueBackground: string;
}

const PALETTES: Record<'light' | 'dark', Palette> = {
  light: { background: '#eeeeec', land: '#e6e6e3', green: '#dfe1dd', water: '#cfd4d6', building: '#d9d9d6', roadCasing: '#d2d2cf', road: '#fafafa', venueBackground: '#e4e8ee' },
  dark: { background: '#1b1d20', land: '#212428', green: '#252a2b', water: '#15181b', building: '#2a2d31', roadCasing: '#17191c', road: '#33373c', venueBackground: '#0c1118' },
};

const clamp01 = (n: number): number => Math.min(1, Math.max(0, Number.isFinite(n) ? n : 1));

/** Opacity as a zoom expression, or the plain number when there is no fade. */
function opacityOf(base: number, fade: BasemapFade | undefined): unknown {
  if (!fade) return base;
  const to = Math.max(fade.toZoom ?? fade.fromZoom + 2, fade.fromZoom + 0.01);
  return ['interpolate', ['linear'], ['zoom'], fade.fromZoom, base, to, 0];
}

const FILL = ['==', ['geometry-type'], 'Polygon'];
const ROAD_MINOR = ['in', ['get', 'class'], ['literal', ['minor', 'service', 'track', 'path', 'pedestrian']]];
const ROAD_MAJOR = ['in', ['get', 'class'], ['literal', ['motorway', 'trunk', 'primary', 'secondary', 'tertiary']]];

/** The basemap's sources and layers (bottom first), for hosts that compose their own style. */
export function basemapLayers(options: BasemapOptions = {}): { sources: Record<string, unknown>; layers: unknown[] } {
  const palette = PALETTES[options.tone === 'dark' ? 'dark' : 'light'];
  const base = clamp01(options.opacity ?? 1);
  const opacity = opacityOf(base, options.fade);
  const src = { source: BASEMAP_SOURCE_ID };
  const id = (name: string): string => `${BASEMAP_LAYER_PREFIX}${name}`;
  const fill = (name: string, layer: string, color: string, filter?: unknown): unknown => ({
    id: id(name), type: 'fill', ...src, 'source-layer': layer, ...(filter ? { filter } : {}),
    paint: { 'fill-color': color, 'fill-opacity': opacity },
  });
  const line = (name: string, layer: string, color: string, filter: unknown, width: unknown, extra: Record<string, unknown> = {}): unknown => ({
    id: id(name), type: 'line', ...src, 'source-layer': layer, filter, layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: { 'line-color': color, 'line-width': width, 'line-opacity': opacity, ...extra },
  });
  const fadeBackground = options.fade
    ? ['interpolate', ['linear'], ['zoom'], options.fade.fromZoom, palette.background, Math.max(options.fade.toZoom ?? options.fade.fromZoom + 2, options.fade.fromZoom + 0.01), options.venueBackground ?? palette.venueBackground]
    : palette.background;
  return {
    sources: {
      [BASEMAP_SOURCE_ID]: { type: 'vector', url: options.tilesUrl ?? BASEMAP_TILES_URL, attribution: BASEMAP_ATTRIBUTION },
    },
    layers: [
      { id: id('background'), type: 'background', paint: { 'background-color': fadeBackground } },
      fill('landuse', 'landuse', palette.land),
      fill('landcover', 'landcover', palette.green),
      fill('park', 'park', palette.green),
      fill('water', 'water', palette.water, FILL),
      line('waterway', 'waterway', palette.water, ['==', ['geometry-type'], 'LineString'], ['interpolate', ['linear'], ['zoom'], 10, 0.5, 18, 4]),
      fill('building', 'building', palette.building),
      line('road-minor-casing', 'transportation', palette.roadCasing, ROAD_MINOR, ['interpolate', ['linear'], ['zoom'], 13, 0.6, 20, 9]),
      line('road-major-casing', 'transportation', palette.roadCasing, ROAD_MAJOR, ['interpolate', ['linear'], ['zoom'], 8, 0.8, 20, 22]),
      line('road-minor', 'transportation', palette.road, ROAD_MINOR, ['interpolate', ['linear'], ['zoom'], 13, 0.3, 20, 7]),
      line('road-major', 'transportation', palette.road, ROAD_MAJOR, ['interpolate', ['linear'], ['zoom'], 8, 0.5, 20, 19]),
    ],
  };
}

/**
 * A complete MapLibre style: the OpenFreeMap underlay, then nothing else. `attachVenue` adds the venue layers on top,
 * so the venue, its 3D units, labels and route always draw above the street map.
 */
export function basemapStyle(options: BasemapOptions = {}): Record<string, unknown> {
  const { sources, layers } = basemapLayers(options);
  return {
    ...(BLANK_STYLE as object),
    sources,
    layers,
    ...(options.fontUrl ? { 'font-faces': labelFontFaces(options.fontUrl) } : {}),
  };
}

/**
 * Map constructor options for a basemap map: the style plus an attribution control that cannot be turned off.
 * Spread it into `new maplibregl.Map({ container, ...basemapMapOptions(), ... })` after any `attributionControl` of your own.
 */
export function basemapMapOptions(options: BasemapOptions = {}): {
  style: Record<string, unknown>;
  attributionControl: { compact: false; customAttribution: string };
} {
  return { style: basemapStyle(options), attributionControl: { compact: false, customAttribution: BASEMAP_ATTRIBUTION } };
}

/**
 * The theme to pass as `attachVenue(..., { cartography: { theme } })` on a basemap map. The cartography stack draws an
 * opaque background layer; this makes it transparent so the street map shows through, and leaves every other colour alone.
 */
export function basemapTheme(theme: WayfindTheme): WayfindTheme {
  return { ...theme, color: { ...theme.color, background: 'rgba(0, 0, 0, 0)' } };
}
