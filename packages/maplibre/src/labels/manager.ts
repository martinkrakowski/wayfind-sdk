import type { FeatureId, LevelId, Space, Venue, VenuePoint } from '@wayfind-sdk/core';
import { registerIcons, unregisterIcons } from '../icons/register.js';
import type { WayfindTheme } from '../theme/types.js';
import type { MapLike } from '../types.js';
import { BLANK_IMAGE_ID, BLOCKER_SOURCE_ID, buildLabelLayers, fittedTextSize, LABEL_LAYER_IDS, LABEL_SOURCE_ID, labelFilters, labelPaint } from './layers.js';
import { buildLabelFeatures } from './prepare.js';


type SourceWithData = { setData?: (data: unknown) => unknown };

export interface LabelManagerOptions {
  readonly map: MapLike;
  readonly venue: Venue;
  readonly theme: WayfindTheme;
  readonly levelId: LevelId;
  /** The text of a space's label, or undefined for none. */
  readonly textOf: (space: Space) => string | undefined;
  readonly locales: readonly string[];
}

const collection = (features: unknown[]): unknown => ({ type: 'FeatureCollection', features });

function blockerFeature(at: VenuePoint): unknown {
  return { type: 'Feature', geometry: { type: 'Point', coordinates: [at.position[0], at.position[1]] }, properties: { levelId: at.levelId } };
}

/**
 * Owns the symbol labels of one attached venue: the label and blocker sources, the four label layers and the
 * icon images. The controller creates it when `cartography` and `labels` are both on.
 */
export class LabelManager {
  private theme: WayfindTheme;
  private level: LevelId;
  private pinned: readonly string[] = [];
  private scale = 1;
  private readonly map: MapLike;

  constructor(options: LabelManagerOptions) {
    this.map = options.map;
    this.theme = options.theme;
    this.level = options.levelId;
    const features = buildLabelFeatures(options.venue, options.textOf, options.theme, options.locales);
    this.map.addSource(LABEL_SOURCE_ID, { type: 'geojson', promoteId: 'id', data: collection(features) });
    this.map.addSource(BLOCKER_SOURCE_ID, { type: 'geojson', data: collection([]) });
    registerIcons(this.map, options.theme);
    this.map.addImage(BLANK_IMAGE_ID, { width: 1, height: 1, data: new Uint8Array(4) });
    for (const layer of buildLabelLayers(this.theme, this.level, this.pinned, this.scale)) this.map.addLayer(layer);
  }

  setLevel(levelId: LevelId): void {
    this.level = levelId;
    this.refilter();
  }

  setPinned(spaceIds: readonly FeatureId[]): void {
    this.pinned = [...spaceIds];
    this.refilter();
  }

  setScale(scale: number): void {
    if (!(scale > 0)) throw new Error('Label scale must be above 0');
    this.scale = scale;
    this.applyTextSize();
    this.map.setLayoutProperty(LABEL_LAYER_IDS.amenity, 'icon-size', scale);
    this.map.setLayoutProperty(LABEL_LAYER_IDS.entrance, 'icon-size', scale);
  }

  /** Recolour text and icons for a new theme. Geometry-derived data and the font stack are kept. */
  setTheme(theme: WayfindTheme): void {
    this.theme = theme;
    for (const id of [LABEL_LAYER_IDS.unit, LABEL_LAYER_IDS.amenity, LABEL_LAYER_IDS.entrance, LABEL_LAYER_IDS.pinned]) {
      for (const [name, value] of Object.entries(labelPaint(theme))) this.map.setPaintProperty(id, name, value);
    }
    this.applyTextSize();
    registerIcons(this.map, theme);
  }

  /** Keep labels clear of the HTML markers at these points (always-visible markers). */
  setBlockers(points: readonly VenuePoint[]): void {
    const source = this.map.getSource(BLOCKER_SOURCE_ID) as SourceWithData | undefined;
    source?.setData?.(collection(points.map(blockerFeature)));
  }

  destroy(): void {
    for (const id of Object.values(LABEL_LAYER_IDS)) if (this.map.getLayer(id)) this.map.removeLayer(id);
    for (const id of [LABEL_SOURCE_ID, BLOCKER_SOURCE_ID]) if (this.map.getSource(id)) this.map.removeSource(id);
    unregisterIcons(this.map);
    if (this.map.hasImage(BLANK_IMAGE_ID)) this.map.removeImage(BLANK_IMAGE_ID);
  }

  private refilter(): void {
    const filters = labelFilters(this.level, this.pinned);
    for (const [key, id] of Object.entries(LABEL_LAYER_IDS)) this.map.setFilter(id, filters[key as keyof typeof filters]);
  }

  private applyTextSize(): void {
    this.map.setLayoutProperty(LABEL_LAYER_IDS.unit, 'text-size', fittedTextSize(this.theme, this.scale));
    this.map.setLayoutProperty(LABEL_LAYER_IDS.pinned, 'text-size', fittedTextSize(this.theme, this.scale, true));
  }
}
