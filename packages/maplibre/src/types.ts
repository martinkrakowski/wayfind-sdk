import type { A11yMessages } from './a11y/describe.js';
import type { QualityTier } from './quality/tiers.js';
import type { ThemeInput, WayfindTheme } from './theme/types.js';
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
  getCanvas(): { style: { cursor: string }; parentElement?: HTMLElement | null;
    setAttribute?(name: string, value: string): void;
    addEventListener?(type: string, listener: (event: Event) => void): void;
    removeEventListener?(type: string, listener: (event: Event) => void): void;
  };
  getBounds(): { contains(lngLat: [number, number]): boolean };
  getBearing(): number;
  setPaintProperty(layerId: string, name: string, value: unknown): unknown;
  setLight(light: Record<string, unknown>): unknown;
  setLayoutProperty(layerId: string, name: string, value: unknown): unknown;
  addImage(id: string, image: unknown, options?: { pixelRatio?: number; sdf?: boolean }): unknown;
  updateImage(id: string, image: unknown): unknown;
  hasImage(id: string): boolean;
  removeImage(id: string): unknown;
  project(lngLat: [number, number]): { x: number; y: number };
  getPitch(): number;
  /** Quality tiers and context-loss recovery use these when the map has them (maplibre-gl does). */
  setPixelRatio?(ratio: number): unknown;
  setLayerZoomRange?(layerId: string, minzoom: number, maxzoom: number): unknown;
  triggerRepaint?(): unknown;
}
export interface MarkerLike { setLngLat(lngLat: [number, number]): unknown; addTo(map: any): unknown; remove(): unknown; getElement(): HTMLElement }
export interface MarkerConstructorOptions {
  element: HTMLElement;
  anchor?: string;
  /** `map` lays the marker on the floor plane; the default keeps it facing the viewer. */
  pitchAlignment?: 'map' | 'viewport';
  rotationAlignment?: 'map' | 'viewport';
}
export type MarkerConstructor = new (options: MarkerConstructorOptions) => MarkerLike;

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
/** `select` and `hover` events: the unit now selected or hovered, or null. */
export interface UnitEvent { unitId: FeatureId | null }
export interface MarkerHandle { setPoint(at: VenuePoint): void; remove(): void }
/** `always` is never hidden or faded; `high` wins a screen collision over `normal`. */
export type MarkerRank = 'always' | 'high' | 'normal';
export interface MarkerOptions {
  at: VenuePoint;
  element: HTMLElement;
  anchor?: string;
  allLevels?: boolean;
  /** Default `normal`. */
  rank?: MarkerRank;
  /** Metres above the floor the marker's anchor sits at: `roof` is the block height under it. Default `ground`. */
  altitude?: 'ground' | 'roof' | number;
  /** Lie on the floor plane instead of facing the viewer. */
  flat?: boolean;
  /** Accessible name. */
  label?: string;
  /** Click, Enter or Space. Makes the marker a button. */
  onActivate?: () => void;
}
export interface HereOptions { label?: string }
/** Layers that draw and answer pointer queries for the active level, once something else owns the level drawing. */
export interface LevelLayers { hit: readonly string[]; occluders: readonly string[] }
export interface AttachVenueOptions {
  /** Pass maplibregl.Marker. Required: labels and markers use it. */
  Marker: MarkerConstructor;
  initialLevelId?: LevelId;
  theme?: Partial<VenueTheme>;
  /** true: occupant or space name. false: none. Function: custom text; return undefined to skip. */
  labels?: boolean | ((space: Space, venue: Venue) => string | undefined);
  labelMinZoom?: number;
  labelLocales?: readonly string[];
  /** true (default): highlight the space under the pointer. false: no hover. Function: highlight only spaces it accepts; clicks still report every space. */
  hover?: boolean | ((space: Space) => boolean);
  /**
   * Draw the venue as lit, extruded 3D blocks with a theme, instead of flat fills. Create the map with
   * `cartographyMapOptions()` so antialiasing and the pitch limit are set.
   */
  cartography?: boolean | CartographyOptions;
  /**
   * Selection, keyboard focus, disabled units, the live region and the extra keys. Pass `createInteraction` from
   * `@wayfind-sdk/maplibre/interaction`; it lives in its own entry point so the core entry stays small. `VenueMapView` passes it.
   */
  interaction?: InteractionFactory;
  /** false: no pointer hover, click or keyboard handling; the map only displays. Default true. */
  interactive?: boolean;
  /** true: a click selects the unit under the pointer (and an empty click clears the selection). Default false: a click only reports. */
  selectOnClick?: boolean;
  /** Reword or translate what the map announces and labels itself with. */
  messages?: Partial<A11yMessages>;
  /** The map's accessible name. Default: the venue's name through `messages.mapLabel`. */
  ariaLabel?: string;
  /** Selection lift without animation. Default: the prefers-reduced-motion media query. */
  reducedMotion?: boolean;
}
export interface CartographyOptions {
  /** A theme object, or `light`, `dark`, `high-contrast`, or `auto` (follows the OS). Default `auto`. */
  theme?: ThemeInput;
}
export interface VenueMapController {
  readonly map: MapLike;
  readonly venue: Venue;
  /** The flat colours route and marker code reads. In 3D mode they follow the active theme. */
  readonly theme: VenueTheme;
  /** Resolves at the map's first idle, once the default level is drawn. */
  readonly ready: Promise<void>;
  /** The active 3D theme, or null in flat mode. */
  getActiveTheme(): WayfindTheme | null;
  /** Switch theme without reloading the style. Throws in flat mode. */
  setTheme(theme: ThemeInput): void;
  /** The tier in force, or null when `createQuality` has not been used. */
  getQualityTier(): QualityTier | null;
  /** Used by `createQuality` (`@wayfind-sdk/maplibre/quality`). */
  setQualityTier(tier: QualityTier | null): void;
  getLevel(): LevelId;
  setLevel(levelId: LevelId): void;
  /**
   * For the multi-floor controller: hide this controller's own level layers and use `layers` for pointer hits and for
   * covering markers. After this, `setLevel` no longer changes any layer filter. Call again to change the layers.
   */
  useLevelLayers(layers: LevelLayers): void;
  /**
   * Select a unit (a space id), or clear the selection with null: it lifts, is announced and `select` fires. A disabled
   * unit cannot be selected. Needs the `interaction` option, as do the other methods below up to `announce`.
   */
  select(unitId: FeatureId | null): void;
  getSelected(): FeatureId | null;
  /** Give a unit keyboard focus: a ring is drawn around it and the map pans to it when it is out of view. null removes the ring. */
  setFocusedUnit(unitId: FeatureId | null): void;
  getFocusedUnit(): FeatureId | null;
  /** Units that cannot be hovered or selected and are drawn in the disabled colour. Replaces the previous set. */
  setDisabled(unitIds: readonly FeatureId[]): void;
  /** Named, listable units on the current floor whose centre is in view, sorted by name. The list `MapUnitList` shows. */
  getUnitsInView(): Array<{ id: FeatureId; name: string }>;
  /** Say something through the map's polite live region. Does nothing without the `interaction` option. */
  announce(text: string): void;
  /** Say that route step `index` (0-based) of `count` is shown. Does nothing without the `interaction` option. */
  announceStep(index: number, count: number, text: string): void;
  /** The `messages` given to `attachVenue`: only the overrides. Merge them over `DEFAULT_MESSAGES`. */
  readonly messages: Partial<A11yMessages>;
  setSpaceState(spaceId: FeatureId, state: SpaceState | null): void;
  addMarker(options: MarkerOptions): MarkerHandle;
  /** The "you are here" marker: a floor-aligned pulse ring that is never hidden. `null` removes it. */
  setHere(at: VenuePoint | null, options?: HereOptions): void;
  /** Spaces whose labels are always shown and win placement. Needs `cartography` and `labels`. */
  setPinnedLabels(spaceIds: readonly FeatureId[]): void;
  /** Multiplies label text size and amenity icon size (1 is the theme's size). Needs `cartography` and `labels`. */
  setLabelScale(scale: number): void;
  on(type: 'click', handler: (event: VenueClickEvent) => void): () => void;
  on(type: 'select' | 'hover', handler: (event: UnitEvent) => void): () => void;
  on(type: 'levelchange', handler: (event: { levelId: LevelId; previous: LevelId }) => void): () => void;
  on(type: 'themechange', handler: (event: { theme: WayfindTheme }) => void): () => void;
  destroy(): void;
}
export interface CameraOptions {
  padding?: number | { top: number; right: number; bottom: number; left: number };
  bearingDeg?: number; pitchDeg?: number; maxZoom?: number; durationMs?: number;
  /** Default: the prefers-reduced-motion media query when available, else false. */
  reducedMotion?: boolean;
}
export interface RouteOverlayOptions { showTransfers?: boolean; showDestination?: boolean }

/** What an interaction module is given by the controller. */
export interface InteractionHost {
  readonly map: MapLike;
  readonly venue: Venue;
  readonly options: AttachVenueOptions;
  /** The active 3D theme, or null in flat mode. */
  theme(): WayfindTheme | null;
  /** Write feature state for a space on every source that carries it. */
  setState(id: FeatureId, state: Record<string, unknown>): void;
  getLevel(): LevelId;
  setLevel(levelId: LevelId): void;
  emit(type: 'select', event: UnitEvent): void;
}

export interface Interaction {
  readonly selected: FeatureId | null;
  readonly focused: FeatureId | null;
  isDisabled(id: FeatureId): boolean;
  select(unitId: FeatureId | null): void;
  focus(unitId: FeatureId | null): void;
  setDisabled(unitIds: readonly FeatureId[]): void;
  unitsInView(): Array<{ id: FeatureId; name: string }>;
  announce(text: string): void;
  announceStep(index: number, count: number, text: string): void;
  /** The floor changed to `levelId`. */
  levelChanged(levelId: LevelId): void;
  /** The theme changed. */
  themeChanged(): void;
  destroy(): void;
}
export type InteractionFactory = (host: InteractionHost) => Interaction;
