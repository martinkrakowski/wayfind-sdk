import { pointInPolygon } from '@wayfind-sdk/core';
import type { Venue, VenuePoint } from '@wayfind-sdk/core';
import type { MapLike, MarkerConstructor, MarkerHandle, MarkerLike, MarkerOptions, MarkerRank } from '../types.js';

/** A marker whose ground point is hidden by a block fades to 40%. MapLibre owns the element's own `opacity`, so the fade is a filter. */
const COVERED_FILTER = 'opacity(0.4)';
/** The occlusion query and the stacking run at most this often while the camera moves. */
const MOVE_THROTTLE_MS = 100;
const RANK_WEIGHT: Record<MarkerRank, number> = { always: 2, high: 1, normal: 0 };
const PX_PER_M_AT_ZOOM_0_EQUATOR = 512 / 40_075_016.686;

export interface MarkerManagerOptions {
  readonly map: MapLike;
  readonly Marker: MarkerConstructor;
  readonly venue: Venue;
  readonly getLevel: () => string;
  /** Layers whose blocks can cover a marker. Empty in flat mode, where nothing covers anything. */
  readonly occluders: readonly string[];
  /** Metres from the floor to the roof of the block under a point. */
  readonly roofHeightAt: (at: VenuePoint) => number;
  /** Called with the points of always-visible markers whenever that set changes. */
  readonly onAlwaysChange?: (points: readonly VenuePoint[]) => void;
}

interface Entry extends Required<Pick<MarkerOptions, 'rank' | 'altitude' | 'allLevels'>> {
  readonly marker: MarkerLike;
  readonly element: HTMLElement;
  at: VenuePoint;
  readonly dispose: () => void;
}

/** A sorted copy. The sort is stable, so ties keep their order. */
function sortedBy<T>(items: readonly T[], compare: (a: T, b: T) => number): T[] {
  const copy = [...items];
  copy.sort(compare);
  return copy;
}

function altitudeMetres(altitude: 'ground' | 'roof' | number, roof: () => number): number {
  if (altitude === 'roof') return roof();
  return altitude === 'ground' ? 0 : altitude;
}

function makeAccessible(element: HTMLElement, { label, onActivate }: MarkerOptions): () => void {
  if (label) element.setAttribute('aria-label', label);
  if (!onActivate) {
    if (label) element.setAttribute('role', 'img');
    return () => undefined;
  }
  element.setAttribute('role', 'button');
  element.tabIndex = 0;
  const onKey = (event: KeyboardEvent): void => {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    event.preventDefault();
    onActivate();
  };
  element.addEventListener('click', onActivate);
  element.addEventListener('keydown', onKey);
  return () => {
    element.removeEventListener('click', onActivate);
    element.removeEventListener('keydown', onKey);
  };
}

/**
 * HTML markers over a 3D map: shown on their level only, stacked by screen height so nearer ones sit on top,
 * faded where a block in front of them hides their ground point, and thinned where lower-ranked ones collide.
 */
export class MarkerManager {
  private readonly entries = new Set<Entry>();
  private lastRun = 0;
  private readonly onMove = (): void => {
    if (performance.now() - this.lastRun >= MOVE_THROTTLE_MS) this.refresh(false);
  };
  private readonly onSettle = (): void => this.refresh(false);

  constructor(private readonly options: MarkerManagerOptions) {
    for (const [type, listener] of this.listeners()) options.map.on(type, listener);
  }

  add(options: MarkerOptions): MarkerHandle {
    const { element, at, flat, anchor } = options;
    element.classList.add('wf-marker');
    const marker = new this.options.Marker({ element, ...(anchor && { anchor }), ...(flat && { pitchAlignment: 'map', rotationAlignment: 'map' }) });
    marker.setLngLat([at.position[0], at.position[1]]);
    marker.addTo(this.options.map);
    const entry: Entry = { marker, element, at, rank: options.rank ?? 'normal', allLevels: options.allLevels === true, altitude: options.altitude ?? 'ground', dispose: makeAccessible(element, options) };
    this.entries.add(entry);
    this.refresh();
    return {
      setPoint: (next) => {
        entry.at = next;
        marker.setLngLat([next.position[0], next.position[1]]);
        this.refresh();
      },
      remove: () => {
        this.remove(entry);
        this.refresh();
      },
    };
  }

  /**
   * Re-evaluate every marker after the level, the markers or the camera changed. `markersChanged` also reports the
   * always-visible set, which a camera move cannot change.
   */
  refresh(markersChanged = true): void {
    this.lastRun = performance.now();
    const shown = [...this.entries].filter((entry) => entry.allLevels || entry.at.levelId === this.options.getLevel());
    for (const entry of this.entries) entry.element.style.display = shown.includes(entry) ? '' : 'none';
    const placed = shown.map((entry) => ({ entry, y: this.place(entry) }));
    this.thin(sortedBy(placed, (a, b) => RANK_WEIGHT[b.entry.rank] - RANK_WEIGHT[a.entry.rank] || b.y - a.y).map((item) => item.entry));
    if (markersChanged) this.options.onAlwaysChange?.(shown.filter((entry) => entry.rank === 'always').map((entry) => entry.at));
  }

  destroy(): void {
    for (const [type, listener] of this.listeners()) this.options.map.off(type, listener);
    for (const entry of this.entries) this.remove(entry);
  }

  private listeners(): Array<[string, () => void]> {
    return [['move', this.onMove], ['moveend', this.onSettle], ['idle', this.onSettle]];
  }

  private remove(entry: Entry): void {
    if (!this.entries.delete(entry)) return;
    entry.dispose();
    entry.marker.remove();
  }

  /** Stack by screen height, lift to altitude, fade when covered. Returns the marker's screen y. */
  private place(entry: Entry): number {
    const { map, roofHeightAt } = this.options;
    const [lng, lat] = entry.at.position;
    const point = map.project([lng, lat]);
    const { style } = entry.element;
    style.zIndex = String(RANK_WEIGHT[entry.rank] * 100_000 + Math.round(point.y) + 50_000);
    const metres = altitudeMetres(entry.altitude, () => roofHeightAt(entry.at));
    const lift = Math.round(metres * PX_PER_M_AT_ZOOM_0_EQUATOR * 2 ** map.getZoom() / Math.cos((lat * Math.PI) / 180) * Math.sin((map.getPitch() * Math.PI) / 180));
    style.translate = lift === 0 ? '' : `0 ${-lift}px`;
    style.filter = this.isCovered(entry, point) ? COVERED_FILTER : '';
    return point.y;
  }

  /** True when a block in front hides the marker's ground point, unless the marker stands inside that block. */
  private isCovered(entry: Entry, point: { x: number; y: number }): boolean {
    const { map, venue, occluders } = this.options;
    if (entry.rank === 'always' || occluders.length === 0) return false;
    return map.queryRenderedFeatures([point.x, point.y], { layers: [...occluders] }).some((hit) => {
      const space = venue.space(String(hit.properties?.id));
      return space !== undefined && !pointInPolygon(entry.at.position, space.geometry);
    });
  }

  /** Highest rank first, nearest first within a rank: `always` markers keep their place, the others yield to what already holds the space. */
  private thin(ordered: readonly Entry[]): void {
    const taken: DOMRect[] = [];
    for (const entry of ordered) {
      const box = entry.element.getBoundingClientRect();
      const clash = entry.rank !== 'always' && taken.some((o) => box.left < o.right && box.right > o.left && box.top < o.bottom && box.bottom > o.top);
      entry.element.style.visibility = clash ? 'hidden' : '';
      if (!clash) taken.push(box);
    }
  }
}
