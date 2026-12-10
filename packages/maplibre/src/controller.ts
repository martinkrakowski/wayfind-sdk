import { localize } from '@wayfind-sdk/core';
import type { FeatureId, LevelId, Occupant, Space, Venue, VenuePoint } from '@wayfind-sdk/core';
import { resolveTheme } from './theme.js';
import { buildVenueLayers, buildVenueSources, LAYER_IDS, levelFilter, SOURCE_IDS } from './venue-layers.js';
import type {
  AttachVenueOptions,
  MapLike,
  MarkerHandle,
  MarkerLike,
  SpaceState,
  VenueClickEvent,
  VenueMapController,
} from './types.js';

type Handlers = {
  click: Array<(event: VenueClickEvent) => void>;
  levelchange: Array<(event: { levelId: LevelId; previous: LevelId }) => void>;
};

interface PlacedMarker {
  readonly marker: MarkerLike;
  readonly element: HTMLElement;
  at: VenuePoint;
  readonly allLevels: boolean;
}

const DEFAULT_LABEL_MIN_ZOOM = 17;
const LABELLED_CATEGORIES: ReadonlySet<string> = new Set(['unit', 'restroom']);

function setVisible(element: HTMLElement, visible: boolean): void {
  element.style.display = visible ? '' : 'none';
}

function stateTarget(spaceId: FeatureId): { source: string; id: string } {
  return { source: SOURCE_IDS.spaces, id: spaceId };
}

class Controller implements VenueMapController {
  readonly theme;
  private level: LevelId;
  private destroyed = false;
  private readonly handlers: Handlers = { click: [], levelchange: [] };
  private readonly markers = new Set<PlacedMarker>();
  private labelMarkers: PlacedMarker[] = [];
  private readonly spaceStates = new Map<FeatureId, SpaceState>();
  private hovered: FeatureId | undefined;
  private readonly listeners: Array<[string, (event: any) => void]> = [];

  constructor(
    readonly map: MapLike,
    readonly venue: Venue,
    private readonly options: AttachVenueOptions,
  ) {
    this.theme = resolveTheme(options.theme);
    this.level = this.resolveInitialLevel();
    this.addSourcesAndLayers();
    this.rebuildLabels();
    this.listen('zoom', () => this.updateLabelVisibility());
    this.listen('click', (event) => this.handleClick(event));
    if (options.hover !== false) this.listen('mousemove', (event) => this.handleMove(event));
  }

  getLevel(): LevelId {
    return this.level;
  }

  setLevel(levelId: LevelId): void {
    if (!this.venue.level(levelId)) throw new Error(`Unknown level: ${levelId}`);
    if (levelId === this.level) return;
    const previous = this.level;
    this.level = levelId;
    const filter = levelFilter(levelId);
    for (const id of Object.values(LAYER_IDS)) this.map.setFilter(id, filter);
    this.clearHover();
    this.rebuildLabels();
    for (const placed of this.markers) this.updatePlacedVisibility(placed);
    for (const handler of this.handlers.levelchange.slice()) handler({ levelId, previous });
  }

  setSpaceState(spaceId: FeatureId, state: SpaceState | null): void {
    if (!this.venue.space(spaceId)) throw new Error(`Unknown space: ${spaceId}`);
    if (state === null) {
      this.spaceStates.delete(spaceId);
      if (this.hovered === spaceId) this.hovered = undefined;
      this.map.removeFeatureState(stateTarget(spaceId));
      return;
    }
    this.spaceStates.set(spaceId, { ...this.spaceStates.get(spaceId), ...state });
    const next: Record<string, unknown> = {};
    if ('selected' in state) next.selected = state.selected === true;
    if ('hover' in state) next.hover = state.hover === true;
    if ('color' in state) next.color = state.color ?? null;
    this.map.setFeatureState(stateTarget(spaceId), next);
  }

  addMarker(options: { at: VenuePoint; element: HTMLElement; anchor?: string; allLevels?: boolean }): MarkerHandle {
    const placed = this.placeMarker(options.at, options.element, options.anchor, options.allLevels === true);
    this.markers.add(placed);
    return {
      setPoint: (at) => {
        placed.at = at;
        placed.marker.setLngLat([at.position[0], at.position[1]]);
        this.updatePlacedVisibility(placed);
      },
      remove: () => {
        if (this.markers.delete(placed)) placed.marker.remove();
      },
    };
  }

  on(type: 'click', handler: (event: VenueClickEvent) => void): () => void;
  on(type: 'levelchange', handler: (event: { levelId: LevelId; previous: LevelId }) => void): () => void;
  on(type: 'click' | 'levelchange', handler: (event: any) => void): () => void {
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
    for (const placed of this.markers) placed.marker.remove();
    this.markers.clear();
    for (const placed of this.labelMarkers) placed.marker.remove();
    this.labelMarkers = [];
    for (const id of Object.values(LAYER_IDS)) if (this.map.getLayer(id)) this.map.removeLayer(id);
    for (const id of Object.values(SOURCE_IDS)) if (this.map.getSource(id)) this.map.removeSource(id);
    this.handlers.click.length = 0;
    this.handlers.levelchange.length = 0;
    this.spaceStates.clear();
    this.hovered = undefined;
  }

  private resolveInitialLevel(): LevelId {
    const wanted = this.options.initialLevelId ?? this.venue.defaultLevelId;
    if (!this.venue.level(wanted)) throw new Error(`Unknown level: ${wanted}`);
    return wanted;
  }

  private addSourcesAndLayers(): void {
    for (const [id, source] of Object.entries(buildVenueSources(this.venue))) this.map.addSource(id, source);
    for (const layer of buildVenueLayers(this.theme, this.level)) this.map.addLayer(layer);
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
    if (!this.options.labels) return;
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
    const features = this.map.queryRenderedFeatures(event.point, { layers: [LAYER_IDS.spaceFill] });
    const spaces: Space[] = [];
    for (const feature of features) {
      const id = feature.properties?.id;
      const space = typeof id === 'string' ? this.venue.space(id) : undefined;
      if (space && !spaces.includes(space)) spaces.push(space);
    }
    return spaces;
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
  }

  private handleMove(event: { point?: unknown }): void {
    const top = this.spacesAt(event)[0];
    if (top?.id !== this.hovered) {
      this.clearHover();
      if (top) {
        this.hovered = top.id;
        this.map.setFeatureState(stateTarget(top.id), { hover: true });
      }
    }
    this.map.getCanvas().style.cursor = top ? 'pointer' : '';
  }

  private clearHover(): void {
    if (this.hovered !== undefined) {
      this.map.setFeatureState(stateTarget(this.hovered), { hover: false });
      this.hovered = undefined;
    }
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
  return new Controller(map, venue, options);
}
