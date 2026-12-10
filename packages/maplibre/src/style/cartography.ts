import type { LevelId, SpaceCategory } from '@wayfind-sdk/core';
import { CATEGORIES } from '../theme/categories.js';
import { darken, subtract } from '../theme/color.js';
import type { WayfindTheme } from '../theme/types.js';
import { sortLayers } from './order.js';

export const CARTOGRAPHY_SOURCE_IDS = { floors: 'wf-floors', units: 'wf-units', roofs: 'wf-roofs', focus: 'wf-focus' } as const;
export const CARTOGRAPHY_LAYER_IDS = {
  background: 'wf-background',
  floor: 'wf-floor',
  floorEdge: 'wf-floor-edge',
  flat: 'wf-unit-flat',
  contact: 'wf-unit-contact',
  drop: 'wf-unit-drop',
  footprint: 'wf-unit-footprint',
  wall: 'wf-unit-wall',
  roofLod: 'wf-unit-roof-lod',
  roof: 'wf-unit-roof',
  focus: 'wf-unit-focus',
} as const;
type LayerKey = keyof typeof CARTOGRAPHY_LAYER_IDS;

/** Layers a click or hover can hit, top first. */
export const CARTOGRAPHY_HIT_LAYERS: readonly string[] = [
  CARTOGRAPHY_LAYER_IDS.roof,
  CARTOGRAPHY_LAYER_IDS.roofLod,
  CARTOGRAPHY_LAYER_IDS.wall,
  CARTOGRAPHY_LAYER_IDS.footprint,
  CARTOGRAPHY_LAYER_IDS.flat,
];

type Paint = Record<string, unknown>;

const state = (key: string): unknown[] => ['boolean', ['feature-state', key], false];
const hasColorState = (): unknown[] => ['!=', ['typeof', ['feature-state', 'color']], 'null'];
/** Metres a selected unit is raised by, animated through feature state. */
export const liftExpression = (): unknown[] => ['number', ['feature-state', 'lift'], 0];

function matchCategory(colors: Record<SpaceCategory, string>, fallback: string, transform: (c: string) => string): unknown {
  const pairs: string[] = [];
  for (const category of CATEGORIES) pairs.push(category, transform(colors[category]));
  return ['match', ['get', 'category'], ...pairs, transform(fallback)];
}

/** Roofs and flat fills: selected, hover, disabled, a per-space colour from `setSpaceState`, then the category colour. */
function surfaceColor(theme: WayfindTheme, compensate: boolean): unknown {
  const { unit } = theme.color;
  const adjust = (c: string): string => (compensate ? subtract(c, theme.light.roofCompensation) : c);
  return [
    'case',
    state('selected'),
    adjust(unit.selected),
    state('hover'),
    adjust(unit.hover),
    state('disabled'),
    adjust(unit.disabled),
    hasColorState(),
    ['to-color', ['feature-state', 'color']],
    matchCategory(unit.byCategory, unit.default, adjust),
  ];
}

/** Walls: a fixed token, or each roof colour darkened. Hover colours the roof only. */
function wallColor(theme: WayfindTheme): unknown {
  const { unit } = theme.color;
  const base = typeof unit.wall === 'string' ? unit.wall : matchCategory(unit.byCategory, unit.default, (c) => darken(c, (unit.wall as { darken: number }).darken));
  return ['case', state('selected'), unit.selectedWall, state('disabled'), darken(unit.disabled, 0.3), base];
}

/** Every themed paint value by layer key. `setTheme` replays this; the builders read it too. */
export function cartographyPaint(theme: WayfindTheme): Record<LayerKey, Paint> {
  const { color, shadow, elevation, light } = theme;
  return {
    background: { 'background-color': color.background },
    floor: { 'fill-color': color.floor },
    floorEdge: { 'line-color': color.floorEdge, 'line-width': 1 },
    flat: { 'fill-color': surfaceColor(theme, false) },
    contact: { 'line-color': color.shadow, 'line-width': shadow.contactWidthPx, 'line-blur': shadow.contactBlurPx, 'line-opacity': shadow.contactOpacity },
    drop: { 'fill-color': color.shadow, 'fill-opacity': shadow.dropOpacity, 'fill-translate': [...shadow.dropOffsetPx] },
    footprint: { 'fill-color': surfaceColor(theme, false) },
    wall: {
      'fill-extrusion-color': wallColor(theme),
      'fill-extrusion-height': ['+', ['get', 'height'], liftExpression()],
      'fill-extrusion-base': 0,
      'fill-extrusion-vertical-gradient': light.verticalGradient,
      'fill-extrusion-opacity': 1,
    },
    roofLod: {
      'fill-extrusion-color': surfaceColor(theme, true),
      'fill-extrusion-base': ['+', ['get', 'height'], liftExpression()],
      'fill-extrusion-height': ['+', ['get', 'height'], liftExpression(), elevation.roofCap],
      'fill-extrusion-vertical-gradient': light.verticalGradient,
      'fill-extrusion-opacity': 1,
    },
    roof: {
      'fill-extrusion-color': surfaceColor(theme, true),
      'fill-extrusion-base': ['+', ['get', 'height'], liftExpression()],
      'fill-extrusion-height': ['+', ['get', 'height'], liftExpression(), elevation.roofCap],
      'fill-extrusion-vertical-gradient': light.verticalGradient,
      'fill-extrusion-opacity': 1,
    },
    focus: {
      'fill-extrusion-color': color.unit.focusRing,
      'fill-extrusion-base': ['get', 'height'],
      'fill-extrusion-height': ['+', ['get', 'height'], elevation.roofCap + theme.interaction.focusRingRaiseM],
      'fill-extrusion-vertical-gradient': false,
      'fill-extrusion-opacity': 1,
    },
  };
}

/** The root light, as `map.setLight` takes it. */
export function cartographyLight(theme: WayfindTheme): Record<string, unknown> {
  const { anchor, position, color, intensity } = theme.light;
  return { anchor, position: [...position], color, intensity };
}

const levelIs = (levelId: LevelId): unknown[] => ['==', ['get', 'levelId'], levelId];
const extrudedOnly = (): unknown[] => ['==', ['get', 'extruded'], true];
const flatOnly = (): unknown[] => ['==', ['get', 'extruded'], false];

/** All cartography layers for one level, bottom to top. */
export function buildCartographyLayers(theme: WayfindTheme, levelId: LevelId): Array<{ id: string } & Record<string, unknown>> {
  const paint = cartographyPaint(theme);
  const { lod } = theme;
  const level = levelIs(levelId);
  const solid = ['all', level, extrudedOnly()];
  const { floors, units, roofs, focus } = CARTOGRAPHY_SOURCE_IDS;
  const ids = CARTOGRAPHY_LAYER_IDS;
  return sortLayers([
    { id: ids.background, type: 'background', paint: paint.background },
    { id: ids.floor, type: 'fill', source: floors, filter: level, paint: paint.floor },
    { id: ids.floorEdge, type: 'line', source: floors, filter: level, paint: paint.floorEdge },
    { id: ids.flat, type: 'fill', source: units, filter: ['all', level, flatOnly()], paint: paint.flat },
    { id: ids.contact, type: 'line', source: units, minzoom: lod.contactMinZoom, filter: solid, layout: { 'line-join': 'round' }, paint: paint.contact },
    { id: ids.drop, type: 'fill', source: units, minzoom: lod.contactMinZoom, filter: solid, paint: paint.drop },
    { id: ids.footprint, type: 'fill', source: units, maxzoom: lod.blockMinZoom, filter: solid, paint: paint.footprint },
    { id: ids.wall, type: 'fill-extrusion', source: units, minzoom: lod.blockMinZoom, filter: solid, paint: paint.wall },
    { id: ids.roofLod, type: 'fill-extrusion', source: units, minzoom: lod.blockMinZoom, maxzoom: lod.rimMinZoom, filter: solid, paint: paint.roofLod },
    { id: ids.roof, type: 'fill-extrusion', source: roofs, minzoom: lod.rimMinZoom, filter: ['all', level], paint: paint.roof },
    { id: ids.focus, type: 'fill-extrusion', source: focus, filter: level, paint: paint.focus },
  ]);
}

/** Layer key by id, so a paint map can be replayed with `setPaintProperty`. */
export function paintByLayerId(theme: WayfindTheme): Array<[string, Paint]> {
  const paint = cartographyPaint(theme);
  return (Object.keys(CARTOGRAPHY_LAYER_IDS) as LayerKey[]).map((key) => [CARTOGRAPHY_LAYER_IDS[key], paint[key]]);
}
