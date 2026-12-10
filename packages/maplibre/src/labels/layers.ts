import type { LevelId } from '@wayfind-sdk/core';
import type { WayfindTheme } from '../theme/types.js';
import { ICON_PREFIX } from '../icons/register.js';
import { sortLayers } from '../style/order.js';
import { MIN_TEXT_PX } from './prepare.js';

export const LABEL_SOURCE_ID = 'wf-labels';
/** Points that reserve screen space for always-visible HTML markers, so labels keep clear of them. */
export const BLOCKER_SOURCE_ID = 'wf-label-blockers';
export const BLANK_IMAGE_ID = 'wf-blank';
/** CSS px a blocker covers: about the size of a marker. */
export const BLOCKER_PX = 36;

export const LABEL_LAYER_IDS = {
  unit: 'wf-label-unit',
  amenity: 'wf-label-amenity',
  entrance: 'wf-label-entrance',
  pinned: 'wf-label-pinned',
  blockers: 'wf-label-blockers',
} as const;
export type LabelLayerKey = keyof typeof LABEL_LAYER_IDS;

/** Amenity names join their icons this many zoom levels above the block threshold (zoom 19 with the default bands). */
const AMENITY_TEXT_ABOVE_BLOCKS = 2;

/** Zoom at which a text band starts, every half zoom level from the block threshold to the maximum. */
const BAND_STEP = 0.5;
const MAX_ZOOM = 24;
const BAND_EPSILON = 0.001;

type Expr = unknown[];
type Stops = ReadonlyArray<readonly [zoom: number, px: number]>;

function sizeAt(stops: Stops, zoom: number): number {
  const first = stops[0];
  const last = stops.at(-1);
  if (!first || !last) return MIN_TEXT_PX;
  if (zoom <= first[0]) return first[1];
  if (zoom >= last[0]) return last[1];
  const upper = stops.findIndex(([z]) => z >= zoom);
  const [z1, v1] = stops[upper - 1] as readonly [number, number];
  const [z2, v2] = stops[upper] as readonly [number, number];
  return v1 + ((v2 - v1) * (zoom - z1)) / (z2 - z1);
}

function scaledStops(theme: WayfindTheme, scale: number): Stops {
  return theme.type.unitSizeStops.map(([zoom, px]) => [zoom, Math.max(MIN_TEXT_PX, px * scale)] as const);
}

/**
 * Text size that is 0 until the unit is wide enough, so a name appears only where the unit can hold it (quality bar
 * L3). A feature property cannot be compared with zoom in a filter, so the fit test lives in the size expression: per
 * half zoom level the size is the theme's size (12 CSS px at the least, quality bar L7) if the feature's `minZoom` has
 * been reached at the start of the band, else 0. Each band is two stops, its start and just before the next band, so
 * the size still follows the theme's stops smoothly inside a band and never ramps up from nothing. `always` skips the
 * fit test, for labels that must show at any zoom.
 */
export function fittedTextSize(theme: WayfindTheme, scale: number, always = false): Expr {
  const stops = scaledStops(theme, scale);
  const pairs: unknown[] = [];
  for (let zoom = theme.lod.blockMinZoom; zoom < MAX_ZOOM; zoom += BAND_STEP) {
    const visible = always || ['<=', ['get', 'minZoom'], zoom];
    pairs.push(zoom, ['case', visible, sizeAt(stops, zoom), 0]);
    pairs.push(zoom + BAND_STEP - BAND_EPSILON, ['case', visible, sizeAt(stops, zoom + BAND_STEP), 0]);
  }
  return ['interpolate', ['linear'], ['zoom'], ...pairs];
}

const isKind = (kind: string): Expr => ['==', ['get', 'kind'], kind];
const onLevel = (levelId: LevelId): Expr => ['==', ['get', 'levelId'], levelId];
const isPinned = (pinned: readonly string[]): Expr => ['in', ['get', 'id'], ['literal', [...pinned]]];

/** Filter of each label layer for the active level and the pinned set. */
export function labelFilters(levelId: LevelId, pinned: readonly string[]): Record<LabelLayerKey, Expr> {
  const level = onLevel(levelId);
  return {
    unit: ['all', level, isKind('unit'), ['!', isPinned(pinned)]],
    amenity: ['all', level, isKind('amenity')],
    entrance: ['all', level, isKind('entrance')],
    pinned: ['all', level, isKind('unit'), isPinned(pinned)],
    blockers: ['==', ['get', 'levelId'], levelId],
  };
}

const selected = (): Expr => ['boolean', ['feature-state', 'selected'], false];

/** Text colours: on a selected block the text and halo swap to the selected-roof pair. */
export function labelPaint(theme: WayfindTheme): Record<string, unknown> {
  const { label, unit } = theme.color;
  return {
    'text-color': ['case', selected(), label.onSelected, label.text],
    'text-halo-color': ['case', selected(), unit.selected, label.halo],
    'text-halo-width': theme.type.haloWidthPx,
  };
}

function textLayout(theme: WayfindTheme, size: Expr): Record<string, unknown> {
  return {
    'text-font': [...theme.type.fontStack],
    'text-size': size,
    'text-max-width': theme.type.maxWidthEm,
    'symbol-height-offset': ['get', 'height'],
  };
}

function iconLayout(theme: WayfindTheme, scale: number): Record<string, unknown> {
  return {
    ...textLayout(theme, ['step', ['zoom'], 0, theme.lod.blockMinZoom + AMENITY_TEXT_ABOVE_BLOCKS, theme.type.amenitySizePx * scale]),
    'icon-image': ['concat', ICON_PREFIX, ['get', 'icon']],
    'icon-size': scale,
    'text-field': ['get', 'text'],
    'text-optional': true,
    'text-anchor': 'top',
    'text-offset': [0, 1.1],
  };
}

/** The label layers for one level, bottom to top, in `layerOrder()`. */
export function buildLabelLayers(theme: WayfindTheme, levelId: LevelId, pinned: readonly string[], scale: number): Array<{ id: string } & Record<string, unknown>> {
  const filters = labelFilters(levelId, pinned);
  const ids = LABEL_LAYER_IDS;
  const paint = labelPaint(theme);
  const symbol = { type: 'symbol', source: LABEL_SOURCE_ID, paint };
  return sortLayers([
    {
      id: ids.unit,
      ...symbol,
      minzoom: theme.lod.blockMinZoom,
      filter: filters.unit,
      layout: { ...textLayout(theme, fittedTextSize(theme, scale)), 'symbol-sort-key': ['get', 'sortKey'], 'text-field': ['get', 'text'] },
    },
    { id: ids.amenity, ...symbol, minzoom: theme.lod.contactMinZoom, filter: filters.amenity, layout: iconLayout(theme, scale) },
    { id: ids.entrance, ...symbol, minzoom: theme.lod.contactMinZoom, filter: filters.entrance, layout: iconLayout(theme, scale) },
    {
      id: ids.pinned,
      ...symbol,
      filter: filters.pinned,
      layout: { ...textLayout(theme, fittedTextSize(theme, scale, true)), 'text-field': ['get', 'text'], 'text-allow-overlap': true },
    },
    {
      id: ids.blockers,
      type: 'symbol',
      source: BLOCKER_SOURCE_ID,
      filter: filters.blockers,
      layout: { 'icon-image': BLANK_IMAGE_ID, 'icon-size': BLOCKER_PX, 'icon-allow-overlap': true },
    },
  ]);
}
