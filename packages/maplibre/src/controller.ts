import { localize, pointInPolygon } from '@wayfind-sdk/core';
import type { FeatureId, LevelId, Occupant, Space, Venue, VenuePoint } from '@wayfind-sdk/core';
import { resolveTheme } from './theme.js';
import { heightOf } from './geometry/derive.js';
import { isExtruded } from './theme/categories.js';
import { lightTheme } from './theme/light.js';
import type { A11yMessages } from './a11y/describe.js';
import { pickSpaces, pointerTraits } from './interaction/picking.js';
import type { PointerTraits } from './interaction/picking.js';
import { LABEL_SOURCE_ID } from './labels/layers.js';
import { LabelManager } from './labels/manager.js';
import type { QualityTier } from './quality/tiers.js';
import { MarkerManager } from './markers/MarkerManager.js';
import { hereMarker } from './markers/presets.js';
import { applyMarkerVariables } from './markers/styles.js';
import { resolveWayfindTheme } from './theme/resolve.js';
import type { ThemeInput, WayfindTheme } from './theme/types.js';
import { CARTOGRAPHY_LAYER_IDS, cartographyLight } from './style/cartography.js';
import { applyThemeToMap, cartographyPresentation, flatPresentation, venueThemeOf } from './presentation.js';
import type { Presentation } from './presentation.js';
import type {
  AttachVenueOptions,
  Interaction,
  InteractionHost,
  HereOptions,
  LevelLayers,
  MapLike,
  MarkerHandle,
  MarkerLike,
  MarkerOptions,
  SpaceState,
  UnitEvent,
  VenueClickEvent,
  VenueMapController,
} from './types.js';

type Handlers = {
  click: Array<(event: VenueClickEvent) => void>;
  select: Array<(event: UnitEvent) => void>;
  hover: Array<(event: UnitEvent) => void>;
  levelchange: Array<(event: { levelId: LevelId; previous: LevelId }) => void>;
  themechange: Array<(event: { theme: WayfindTheme }) => void>;
};

interface PlacedMarker {
  readonly marker: MarkerLike;
  readonly element: HTMLElement;
  at: VenuePoint;
  readonly allLevels: boolean;
}

/** The blocks that can hide a marker standing behind them. */
const OCCLUDING_LAYERS = [CARTOGRAPHY_LAYER_IDS.roof, CARTOGRAPHY_LAYER_IDS.roofLod, CARTOGRAPHY_LAYER_IDS.wall];

const DEFAULT_LABEL_MIN_ZOOM = 17;
const LABELLED_CATEGORIES: ReadonlySet<string> = new Set(['unit', 'restroom']);

function setVisible(element: HTMLElement, visible: boolean): void {
  element.style.display = visible ? '' : 'none';
}

function cartographyTheme(options: AttachVenueOptions): WayfindTheme | null {
  const { cartography } = options;
  if (!cartography) return null;
  return resolveWayfindTheme(typeof cartography === 'object' ? cartography.theme : undefined);
}

class Controller implements VenueMapController {
  theme;
  readonly messages: Partial<A11yMessages>;
  ready: Promise<void> = Promise.resolve();
  private wayfindTheme: WayfindTheme | null;
  private readonly presentation: Presentation;
  private level: LevelId;
  private destroyed = false;
  private readonly handlers: Handlers = { click: [], select: [], hover: [], levelchange: [], themechange: [] };
  private qualityTier: QualityTier | null = null;
  private readonly markers: MarkerManager;
  private readonly labels: LabelManager | null;
  private here: MarkerHandle | null = null;
  private labelMarkers: PlacedMarker[] = [];
  private readonly spaceStates = new Map<FeatureId, SpaceState>();
  private hovered: FeatureId | undefined;
  private hitLayers: readonly string[];
  /** Shared with the marker manager, which reads it on every query: a quality tier switches the checks off by emptying it. */
  private readonly occluders: string[];
  private levelLayersAdopted = false;
  private readonly listeners: Array<[string, (event: any) => void]> = [];
  private readonly interaction: Interaction | null;
  private readonly pointer: PointerTraits = pointerTraits();

  constructor(
    readonly map: MapLike,
    readonly venue: Venue,
    private readonly options: AttachVenueOptions,
  ) {
    this.wayfindTheme = cartographyTheme(options);
    this.theme = this.wayfindTheme ? venueThemeOf(this.wayfindTheme) : resolveTheme(options.theme);
    this.presentation = this.wayfindTheme ? cartographyPresentation(() => this.wayfindTheme ?? this.fail()) : flatPresentation(this.theme);
    this.level = this.resolveInitialLevel();
    this.hitLayers = this.presentation.hitLayers;
    this.occluders = this.wayfindTheme ? [...OCCLUDING_LAYERS] : [];
    this.addSourcesAndLayers();
    this.markers = new MarkerManager({
      map,
      Marker: options.Marker,
      venue,
      getLevel: () => this.level,
      occluders: this.occluders,
      roofHeightAt: (at) => this.roofHeightAt(at),
      onAlwaysChange: (points) => this.labels?.setBlockers(points),
    });
    this.applyMarkerTheme(this.wayfindTheme ?? lightTheme);
    this.labels = this.wayfindTheme && options.labels ? this.createLabels(this.wayfindTheme) : null;
    this.rebuildLabels();
    this.listen('zoom', () => this.updateLabelVisibility());
    this.messages = options.messages ?? {};
    this.interaction = options.interaction?.(this.interactionHost()) ?? null;
    if (options.interactive === false) return;
    this.listen('click', (event) => this.handleClick(event));
    if (options.hover !== false && this.pointer.fine) this.listen('mousemove', (event) => this.handleMove(event));
  }

  /**
   * Set by `createQuality`. The `low` tier switches the marker occlusion checks off; tiers only go down, so they
   * are never switched back on. (Pinned to `TIER_SETTINGS` by a test.)
   */
  setQualityTier(tier: QualityTier | null): void {
    this.qualityTier = tier;
    this.dropOcclusion();
  }

  private dropOcclusion(): void {
    if (this.qualityTier === 'low') this.occluders.length = 0;
  }

  getQualityTier(): QualityTier | null {
    return this.qualityTier;
  }

  /** Second construction step, called by `attachVenue`: starts the first-idle wait. */
  init(): this {
    this.ready = this.whenIdle();
    return this;
  }

  getLevel(): LevelId {
    return this.level;
  }

  getActiveTheme(): WayfindTheme | null {
    return this.wayfindTheme;
  }

  setTheme(input: ThemeInput): void {
    if (!this.wayfindTheme) throw new Error('setTheme needs the cartography option');
    const next = resolveWayfindTheme(input);
    this.wayfindTheme = next;
    this.theme = venueThemeOf(next);
    applyThemeToMap(this.map, next);
    this.labels?.setTheme(next);
    this.applyMarkerTheme(next);
    this.interaction?.themeChanged();
    for (const handler of this.handlers.themechange.slice()) handler({ theme: next });
  }

  setLevel(levelId: LevelId): void {
    if (!this.venue.level(levelId)) throw new Error(`Unknown level: ${levelId}`);
    if (levelId === this.level) return;
    const previous = this.level;
    this.level = levelId;
    if (!this.levelLayersAdopted) for (const layer of this.presentation.layers(levelId)) if (layer.filter !== undefined) this.map.setFilter(layer.id, layer.filter);
    this.clearHover();
    this.labels?.setLevel(levelId);
    this.rebuildLabels();
    this.markers.refresh();
    for (const handler of this.handlers.levelchange.slice()) handler({ levelId, previous });
    this.interaction?.levelChanged(levelId);
  }

  select(unitId: FeatureId | null): void {
    this.needInteraction().select(unitId);
  }

  getSelected(): FeatureId | null {
    return this.needInteraction().selected;
  }

  setFocusedUnit(unitId: FeatureId | null): void {
    this.needInteraction().focus(unitId);
  }

  getFocusedUnit(): FeatureId | null {
    return this.needInteraction().focused;
  }

  setDisabled(unitIds: readonly FeatureId[]): void {
    this.needInteraction().setDisabled(unitIds);
  }

  getUnitsInView(): Array<{ id: FeatureId; name: string }> {
    return this.needInteraction().unitsInView();
  }

  announce(text: string): void {
    this.interaction?.announce(text);
  }

  announceStep(index: number, count: number, text: string): void {
    this.interaction?.announceStep(index, count, text);
  }

  useLevelLayers(layers: LevelLayers): void {
    if (!this.levelLayersAdopted) {
      this.levelLayersAdopted = true;
      for (const id of this.presentation.layerIds) if (this.map.getLayer(id)) this.map.setLayoutProperty(id, 'visibility', 'none');
    }
    this.hitLayers = layers.hit;
    this.occluders.splice(0, this.occluders.length, ...layers.occluders);
    this.dropOcclusion();
  }

  setSpaceState(spaceId: FeatureId, state: SpaceState | null): void {
    if (!this.venue.space(spaceId)) throw new Error(`Unknown space: ${spaceId}`);
    if (state === null) {
      this.spaceStates.delete(spaceId);
      if (this.hovered === spaceId) this.hovered = undefined;
      for (const source of this.stateSources()) this.map.removeFeatureState({ source, id: spaceId });
      return;
    }
    this.spaceStates.set(spaceId, { ...this.spaceStates.get(spaceId), ...state });
    const next: Record<string, unknown> = {};
    if ('selected' in state) next.selected = state.selected === true;
    if ('hover' in state) next.hover = state.hover === true;
    if ('color' in state) next.color = state.color ?? null;
    this.setStateEverywhere(spaceId, next);
  }

  addMarker(options: MarkerOptions): MarkerHandle {
    return this.markers.add(options);
  }

  setHere(at: VenuePoint | null, options: HereOptions = {}): void {
    this.here?.remove();
    this.here = null;
    if (!at) return;
    this.here = this.addMarker({ at, element: hereMarker(), rank: 'always', flat: true, label: options.label ?? 'You are here' });
  }

  setPinnedLabels(spaceIds: readonly FeatureId[]): void {
    for (const id of spaceIds) if (!this.venue.space(id)) throw new Error(`Unknown space: ${id}`);
    this.symbolLabels().setPinned(spaceIds);
  }

  setLabelScale(scale: number): void {
    this.symbolLabels().setScale(scale);
  }

  on(type: 'click', handler: (event: VenueClickEvent) => void): () => void;
  on(type: 'select' | 'hover', handler: (event: UnitEvent) => void): () => void;
  on(type: 'levelchange', handler: (event: { levelId: LevelId; previous: LevelId }) => void): () => void;
  on(type: 'themechange', handler: (event: { theme: WayfindTheme }) => void): () => void;
  on(type: keyof Handlers, handler: (event: any) => void): () => void {
    const list: Array<(event: any) => void> = this.handlers[type];
    list.push(handler);
    return () => {
      const index = list.indexOf(handler);
      if (index >= 0) list.splice(index, 1);
    };
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    for (const [type, listener] of this.listeners) this.map.off(type, listener);
    this.listeners.length = 0;
    this.interaction?.destroy();
    this.markers.destroy();
    this.here = null;
    this.labels?.destroy();
    for (const placed of this.labelMarkers) placed.marker.remove();
    this.labelMarkers = [];
    for (const id of [...this.presentation.layerIds].reverse()) if (this.map.getLayer(id)) this.map.removeLayer(id);
    for (const id of this.presentation.sourceIds) if (this.map.getSource(id)) this.map.removeSource(id);
    for (const list of Object.values(this.handlers)) list.length = 0;
    this.spaceStates.clear();
    this.hovered = undefined;
  }

  private needInteraction(): Interaction {
    if (!this.interaction) throw new Error('Needs the interaction option (createInteraction)');
    return this.interaction;
  }

  private interactionHost(): InteractionHost {
    return {
      map: this.map,
      venue: this.venue,
      options: this.options,
      theme: () => this.wayfindTheme,
      setState: (id, state) => this.setStateEverywhere(id, state),
      getLevel: () => this.level,
      setLevel: (levelId) => this.setLevel(levelId),
      emit: (_type, event) => {
        for (const handler of this.handlers.select.slice()) handler(event);
      },
    };
  }

  private resolveInitialLevel(): LevelId {
    const wanted = this.options.initialLevelId ?? this.venue.defaultLevelId;
    if (!this.venue.level(wanted)) throw new Error(`Unknown level: ${wanted}`);
    return wanted;
  }

  private addSourcesAndLayers(): void {
    for (const [id, source] of Object.entries(this.presentation.sources(this.venue))) this.map.addSource(id, source);
    for (const layer of this.presentation.layers(this.level)) this.map.addLayer(layer);
    if (this.wayfindTheme) this.map.setLight(cartographyLight(this.wayfindTheme));
  }

  /** Marker colours are CSS variables on the markers' parent, so every marker follows the theme. */
  private applyMarkerTheme(theme: WayfindTheme): void {
    const host = this.map.getCanvas().parentElement;
    if (host) applyMarkerVariables(host, theme);
  }

  private stateSources(): string[] {
    return [...this.presentation.stateSources, ...(this.labels ? [LABEL_SOURCE_ID] : [])];
  }

  private setStateEverywhere(spaceId: FeatureId, state: Record<string, unknown>): void {
    for (const source of this.stateSources()) this.map.setFeatureState({ source, id: spaceId }, state);
  }

  private createLabels(theme: WayfindTheme): LabelManager {
    return new LabelManager({ map: this.map, venue: this.venue, theme, levelId: this.level, textOf: (space) => this.labelText(space), locales: this.options.labelLocales ?? [] });
  }

  private symbolLabels(): LabelManager {
    if (!this.labels) throw new Error('Symbol labels need the cartography and labels options');
    return this.labels;
  }

  private roofHeightAt(at: VenuePoint): number {
    const theme = this.wayfindTheme;
    if (!theme) return 0;
    const space = this.venue.spacesOnLevel(at.levelId).find((s) => isExtruded(s.category) && pointInPolygon(at.position, s.geometry));
    return space ? heightOf(space, theme.elevation) + theme.elevation.roofCap : 0;
  }

  private fail(): never {
    throw new Error('No 3D theme in flat mode');
  }

  /** First `idle` after attach. Never resolves on a map that never renders, such as a test double. */
  private whenIdle(): Promise<void> {
    return new Promise((resolve) => {
      const onIdle = (): void => {
        this.map.off('idle', onIdle);
        resolve();
      };
      this.listen('idle', onIdle);
    });
  }

  private listen(type: string, listener: (event: any) => void): void {
    this.listeners.push([type, listener]);
    this.map.on(type, listener);
  }

  private placeMarker(at: VenuePoint, element: HTMLElement, anchor: string | undefined, allLevels: boolean): PlacedMarker {
    const marker = new this.options.Marker(anchor === undefined ? { element } : { element, anchor });
    marker.setLngLat([at.position[0], at.position[1]]);
    marker.addTo(this.map);
    const placed: PlacedMarker = { marker, element, at, allLevels };
    this.updatePlacedVisibility(placed);
    return placed;
  }

  private updatePlacedVisibility(placed: PlacedMarker): void {
    setVisible(placed.element, placed.allLevels || placed.at.levelId === this.level);
  }

  // ---- labels ----

  private labelText(space: Space): string | undefined {
    const { labels, labelLocales } = this.options;
    if (typeof labels === 'function') return labels(space, this.venue);
    if (labels !== true || !LABELLED_CATEGORIES.has(space.category)) return undefined;
    const occupant = this.venue.occupantsOfSpace(space.id)[0];
    return localize(occupant ? occupant.name : space.name, labelLocales);
  }

  private rebuildLabels(): void {
    for (const placed of this.labelMarkers) placed.marker.remove();
    this.labelMarkers = [];
    if (!this.options.labels || this.labels) return;
    for (const space of this.venue.spacesOnLevel(this.level)) {
      const text = this.labelText(space);
      if (!text) continue;
      const element = document.createElement('div');
      element.className = 'wayfind-label';
      element.textContent = text;
      const at: VenuePoint = { position: space.center, levelId: space.levelId };
      this.labelMarkers.push(this.placeMarker(at, element, 'center', false));
    }
    this.updateLabelVisibility();
  }

  private updateLabelVisibility(): void {
    const minZoom = this.options.labelMinZoom ?? DEFAULT_LABEL_MIN_ZOOM;
    const show = this.map.getZoom() >= minZoom;
    for (const placed of this.labelMarkers) setVisible(placed.element, show);
  }

  // ---- pointer events ----

  private spacesAt(event: { point?: unknown }): Space[] {
    return pickSpaces(this.map, this.venue, this.hitLayers, event.point, this.pointer.tolerancePx);
  }

  private occupantsOf(spaces: readonly Space[]): Occupant[] {
    const occupants: Occupant[] = [];
    for (const space of spaces) {
      for (const occupant of this.venue.occupantsOfSpace(space.id)) {
        if (!occupants.includes(occupant)) occupants.push(occupant);
      }
    }
    return occupants;
  }

  private handleClick(event: { point?: unknown; lngLat: { lng: number; lat: number } }): void {
    const spaces = this.spacesAt(event);
    const point: VenuePoint = { position: [event.lngLat.lng, event.lngLat.lat], levelId: this.level };
    const payload: VenueClickEvent = { point, spaces, occupants: this.occupantsOf(spaces) };
    for (const handler of this.handlers.click.slice()) handler(payload);
    if (this.options.selectOnClick === true) this.interaction?.select(spaces.find((space) => !this.interaction?.isDisabled(space.id))?.id ?? null);
  }

  private handleMove(event: { point?: unknown }): void {
    const { hover } = this.options;
    const usable = this.spacesAt(event).filter((space) => !this.interaction?.isDisabled(space.id));
    const top = typeof hover === 'function' ? usable.find((space) => hover(space)) : usable[0];
    this.setHovered(top?.id);
    this.map.getCanvas().style.cursor = top ? 'pointer' : '';
  }

  private setHovered(id: FeatureId | undefined): void {
    if (id === this.hovered) return;
    if (this.hovered !== undefined) this.setStateEverywhere(this.hovered, { hover: false });
    this.hovered = id;
    if (id !== undefined) this.setStateEverywhere(id, { hover: true });
    for (const handler of this.handlers.hover.slice()) handler({ unitId: id ?? null });
  }

  private clearHover(): void {
    this.setHovered(undefined);
    this.map.getCanvas().style.cursor = '';
  }
}

/**
 * Add the venue's levels and spaces to an existing map.
 * The caller owns the map: call this after the map's `load` event, and
 * `destroy()` the controller before removing the map. The controller never creates
 * or destroys the map.
 */
export function attachVenue(map: MapLike, venue: Venue, options: AttachVenueOptions): VenueMapController {
  return new Controller(map, venue, options).init();
}
