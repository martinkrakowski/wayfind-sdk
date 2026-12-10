import type { LevelId } from '@wayfind-sdk/core';
import { ROUTE_LAYER_IDS } from '../route/layers.js';
import { buildCartographyLayers, CARTOGRAPHY_LAYER_IDS, CARTOGRAPHY_SOURCE_IDS, cartographyPaint } from '../style/cartography.js';
import { layerOrder } from '../style/order.js';
import type { WayfindTheme } from '../theme/types.js';
import type { MapLike } from '../types.js';

/** Joins a layer's base id and its level: `wf-unit-wall~level-l1`. */
export const GROUP_SEPARATOR = '~';
export const groupLayerId = (baseId: string, levelId: LevelId): string => `${baseId}${GROUP_SEPARATOR}${levelId}`;

export type GroupKind = 'fill' | 'line' | 'extrusion';
/** Roles with no layer in the single-level cartography: their layers are made here. */
type OwnRole = 'ghostFloor' | 'ghostEdge' | 'slab';
export type GroupRole = 'ghostFloor' | 'ghostEdge' | 'floor' | 'floorEdge' | 'slab' | 'flat' | 'contact' | 'drop' | 'footprint' | 'wall' | 'roofLod' | 'roof';

/** How much of a level shows. `solid` is the level itself, `below` and `above` are its ghost when it neighbours the active level. */
export interface LevelLook {
  solid: number;
  below: number;
  above: number;
  /** Vertical slide in CSS px, positive down. */
  slide: number;
}

/** What the mode and theme decide, as opposed to the look, which changes every frame of a transition. */
export interface GroupState {
  readonly offset: number;
  readonly stacked: boolean;
}

interface RoleInfo {
  readonly kind: GroupKind;
  /** The layer this role's layers are inserted after. */
  readonly anchor: string;
  /** Lies on the ground: cannot be raised, so it is hidden in the stacked view. */
  readonly flat: boolean;
  /** Takes the slide. */
  readonly slides: boolean;
}

const ids = CARTOGRAPHY_LAYER_IDS;
/** Insertion order, bottom to top. */
export const ROLES: Readonly<Record<GroupRole, RoleInfo>> = {
  ghostFloor: { kind: 'fill', anchor: ids.background, flat: true, slides: false },
  ghostEdge: { kind: 'line', anchor: ids.background, flat: true, slides: false },
  floor: { kind: 'fill', anchor: ids.floor, flat: true, slides: true },
  floorEdge: { kind: 'line', anchor: ids.floorEdge, flat: true, slides: true },
  slab: { kind: 'extrusion', anchor: ids.floorEdge, flat: false, slides: true },
  flat: { kind: 'fill', anchor: ids.flat, flat: true, slides: true },
  contact: { kind: 'line', anchor: ids.contact, flat: true, slides: false },
  drop: { kind: 'fill', anchor: ids.drop, flat: true, slides: false },
  footprint: { kind: 'fill', anchor: ids.footprint, flat: true, slides: true },
  wall: { kind: 'extrusion', anchor: ids.wall, flat: false, slides: true },
  roofLod: { kind: 'extrusion', anchor: ids.roofLod, flat: false, slides: true },
  roof: { kind: 'extrusion', anchor: ids.roof, flat: false, slides: true },
};
export const ROLE_ORDER = Object.keys(ROLES) as GroupRole[];

const OPACITY_PROP: Record<GroupKind, string> = { fill: 'fill-layer-opacity', line: 'line-layer-opacity', extrusion: 'fill-extrusion-opacity' };
const TRANSLATE_PROP: Record<GroupKind, string> = { fill: 'fill-translate', line: 'line-translate', extrusion: 'fill-extrusion-translate' };

export interface GroupLayer {
  readonly id: string;
  readonly levelId: LevelId;
  readonly role: GroupRole;
  readonly spec: { id: string } & Record<string, unknown>;
}

type Paint = Record<string, unknown>;

const levelIs = (levelId: LevelId): unknown[] => ['==', ['get', 'levelId'], levelId];
const raised = (expression: unknown, offset: number): unknown => (offset === 0 ? expression : ['+', offset, expression]);

/** Extrusion bounds that sit on a level's floor: walls from the floor up, roofs on top of the walls. */
function elevation(role: GroupRole, theme: WayfindTheme, offset: number): Paint {
  const height = ['get', 'height'];
  if (role === 'wall') return { 'fill-extrusion-base': offset, 'fill-extrusion-height': raised(height, offset) };
  if (role === 'roofLod' || role === 'roof') {
    return { 'fill-extrusion-base': raised(height, offset), 'fill-extrusion-height': raised(['+', height, theme.elevation.roofCap], offset) };
  }
  return {};
}

/** Paint that follows the theme and the level's height, not the transition. */
export function themedPaint(role: GroupRole, theme: WayfindTheme, offset: number): Paint {
  const { color, elevation: tokens } = theme;
  if (role === 'ghostFloor') return { 'fill-color': color.ghost.fill };
  if (role === 'ghostEdge') return { 'line-color': color.ghost.edge, 'line-width': 1 };
  if (role === 'slab') return { 'fill-extrusion-color': color.floor, 'fill-extrusion-base': offset - tokens.slabM, 'fill-extrusion-height': offset };
  // The single-level opacity is dropped: a level's opacity is its look, which changes during a transition.
  const { 'fill-extrusion-opacity': _opacity, ...own } = cartographyPaint(theme)[role as Exclude<GroupRole, OwnRole>];
  return { ...own, ...elevation(role, theme, offset) };
}

/** The weight of a layer in one look. */
function weight(role: GroupRole, look: LevelLook, state: GroupState, theme: WayfindTheme): number {
  const { opacity } = theme;
  if (role === 'ghostFloor') return state.stacked ? 0 : look.below * opacity.ghostBelow;
  if (role === 'ghostEdge') return state.stacked ? 0 : Math.max(look.below * Math.min(1, 2 * opacity.ghostBelow), look.above * opacity.ghostAbove);
  if (role === 'slab') return state.stacked ? look.solid : 0;
  return ROLES[role].flat && state.stacked ? 0 : look.solid;
}

/** Paint that changes during a transition: layer-level opacity, and the slide as a layer translate. */
export function lookPaint(role: GroupRole, look: LevelLook, state: GroupState, theme: WayfindTheme): Paint {
  const info = ROLES[role];
  const paint: Paint = { [OPACITY_PROP[info.kind]]: weight(role, look, state, theme) };
  if (info.slides) paint[TRANSLATE_PROP[info.kind]] = [0, look.slide];
  return paint;
}

const OWN_IDS: Record<OwnRole, string> = { ghostFloor: 'wf-ghost-floor', ghostEdge: 'wf-ghost-edge', slab: 'wf-floor-slab' };
const OWN_SPECS: Record<OwnRole, { type: string; source: string }> = {
  ghostFloor: { type: 'fill', source: CARTOGRAPHY_SOURCE_IDS.floors },
  ghostEdge: { type: 'line', source: CARTOGRAPHY_SOURCE_IDS.units },
  slab: { type: 'fill-extrusion', source: CARTOGRAPHY_SOURCE_IDS.floors },
};

function ownSpec(role: GroupRole, theme: WayfindTheme, levelId: LevelId): Record<string, unknown> {
  if (role in OWN_SPECS) return { ...OWN_SPECS[role as OwnRole], filter: levelIs(levelId) };
  const spec = buildCartographyLayers(theme, levelId).find((layer) => layer.id === CARTOGRAPHY_LAYER_IDS[role as Exclude<GroupRole, OwnRole>]);
  if (!spec) throw new Error(`No cartography layer for ${role}`);
  const { id: _id, paint: _paint, ...rest } = spec;
  return rest;
}

/** The per-level copy of the cartography: ghost, floor, slab, flat fills, shadows and blocks, bottom to top. */
export function buildLevelGroup(theme: WayfindTheme, levelId: LevelId, state: GroupState, look: LevelLook): GroupLayer[] {
  return ROLE_ORDER.map((role) => {
    const base = role in OWN_IDS ? OWN_IDS[role as OwnRole] : CARTOGRAPHY_LAYER_IDS[role as Exclude<GroupRole, OwnRole>];
    const info = ROLES[role];
    const anchorPaint: Paint = info.slides ? { [`${TRANSLATE_PROP[info.kind]}-anchor`]: 'viewport' } : {};
    const paint = { ...anchorPaint, ...themedPaint(role, theme, state.offset), ...lookPaint(role, look, state, theme) };
    const id = groupLayerId(base, levelId);
    return { id, levelId, role, spec: { ...ownSpec(role, theme, levelId), id, paint } };
  });
}

/** `layerOrder()` with each reserved slot replaced by the layers that live in it, so a layer can be placed relative to a route layer. */
function expandedOrder(): string[] {
  const under = Object.values(ROUTE_LAYER_IDS).filter((id) => id !== ROUTE_LAYER_IDS.xray);
  return layerOrder().flatMap((entry) => {
    if (entry === 'slot:route-under') return under;
    if (entry === 'slot:route-over') return [ROUTE_LAYER_IDS.xray];
    return entry.startsWith('slot:') ? [] : [entry];
  });
}

/** The id of the first layer on the map above `anchorId` in the layer order: pass it as `beforeId` to put a layer right after the anchor. */
export function layerAfter(map: Pick<MapLike, 'getLayer'>, anchorId: string): string | undefined {
  const order = expandedOrder();
  return order.slice(order.indexOf(anchorId) + 1).find((id) => map.getLayer(id) !== undefined);
}
