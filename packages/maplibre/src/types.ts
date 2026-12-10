import type { FeatureId, LevelId, Occupant, Space, SpaceCategory, Venue, VenuePoint } from '@wayfind-sdk/core';

/** The subset of maplibre-gl's Map this package uses. A real Map must be assignable to it. */
export interface MapLike {
  addSource(id: string, source: unknown): unknown;
  getSource(id: string): unknown;
  removeSource(id: string): unknown;
  addLayer(layer: unknown, beforeId?: string): unknown;
  getLayer(id: string): unknown;
  removeLayer(id: string): unknown;
  setFilter(layerId: string, filter?: unknown): unknown;
  setFeatureState(target: { source: string; id: string | number }, state: Record<string, unknown>): unknown;
  removeFeatureState(target: { source: string; id?: string | number }, key?: string): unknown;
  queryRenderedFeatures(point: unknown, options?: { layers?: string[] }): Array<{ properties?: Record<string, unknown> | null }>;
  on(type: string, listener: (event: any) => void): unknown;
  off(type: string, listener: (event: any) => void): unknown;
  fitBounds(bounds: [[number, number], [number, number]], options?: Record<string, unknown>): unknown;
  easeTo(options: Record<string, unknown>): unknown;
  getZoom(): number;
  getMaxPitch(): number;
  getCanvas(): { style: { cursor: string } };
}
export interface MarkerLike { setLngLat(lngLat: [number, number]): unknown; addTo(map: any): unknown; remove(): unknown; getElement(): HTMLElement }
export type MarkerConstructor = new (options: { element: HTMLElement; anchor?: string }) => MarkerLike;

export interface VenueTheme {
  levelFill: string;
  spaceFill: Record<SpaceCategory, string>;
  spaceOutline: string;
  selectedFill: string;
  hoverFill: string;
  routeColor: string;
  routeCasingColor: string;
  routeWalkedColor: string;
  routeWidthPx: number;
}
export interface SpaceState { selected?: boolean; hover?: boolean; color?: string | null }
export interface VenueClickEvent { point: VenuePoint; spaces: Space[]; occupants: Occupant[] }
export interface MarkerHandle { setPoint(at: VenuePoint): void; remove(): void }
export interface AttachVenueOptions {
  /** Pass maplibregl.Marker. Required: labels and markers use it. */
  Marker: MarkerConstructor;
  initialLevelId?: LevelId;
  theme?: Partial<VenueTheme>;
  /** true: occupant or space name. false: none. Function: custom text; return undefined to skip. */
  labels?: boolean | ((space: Space, venue: Venue) => string | undefined);
  labelMinZoom?: number;
  labelLocales?: readonly string[];
  hover?: boolean;
}
export interface VenueMapController {
  readonly map: MapLike;
  readonly venue: Venue;
  readonly theme: VenueTheme;
  getLevel(): LevelId;
  setLevel(levelId: LevelId): void;
  setSpaceState(spaceId: FeatureId, state: SpaceState | null): void;
  addMarker(options: { at: VenuePoint; element: HTMLElement; anchor?: string; allLevels?: boolean }): MarkerHandle;
  on(type: 'click', handler: (event: VenueClickEvent) => void): () => void;
  on(type: 'levelchange', handler: (event: { levelId: LevelId; previous: LevelId }) => void): () => void;
  destroy(): void;
}
export interface CameraOptions {
  padding?: number | { top: number; right: number; bottom: number; left: number };
  bearingDeg?: number; pitchDeg?: number; maxZoom?: number; durationMs?: number;
  /** Default: the prefers-reduced-motion media query when available, else false. */
  reducedMotion?: boolean;
}
export interface RouteOverlayOptions { showTransfers?: boolean; showDestination?: boolean }
