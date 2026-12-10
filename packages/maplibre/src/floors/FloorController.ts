import type { Feature } from 'geojson';
import type { LevelId, Venue } from '@wayfind-sdk/core';
import { connectorGeometry } from '../connectors/geometry.js';
import { CONNECTOR_SOURCE_IDS, connectorColor, connectorFormLayer, connectorIconLayer } from '../connectors/layers.js';
import { iconImageId, registerIcons } from '../icons/register.js';
import { LABEL_LAYER_IDS } from '../labels/layers.js';
import { animate } from '../motion/animate.js';
import type { Animation } from '../motion/animate.js';
import { cubicBezier } from '../motion/easing.js';
import { MotionPolicy } from '../motion/policy.js';
import type { MotionMode } from '../motion/policy.js';
import { resolveMotionTokens } from '../motion/tokens.js';
import type { MotionTokens } from '../motion/tokens.js';
import { buildRoutePlan } from '../route/geometry.js';
import { ROUTE_LAYER_IDS } from '../route/layers.js';
import { FloorChangeMarkers } from '../route/floorChange.js';
import { routeRibbon } from '../route/ribbon.js';
import type { RouteController } from '../route/RouteController.js';
import { CARTOGRAPHY_HIT_LAYERS, CARTOGRAPHY_LAYER_IDS } from '../style/cartography.js';
import { layerAboveSlot } from '../style/order.js';
import type { DeepPartial, WayfindTheme } from '../theme/types.js';
import type { MapLike, VenueMapController } from '../types.js';
import { buildLevelGroup, groupLayerId, layerAfter, lookPaint, ROLE_ORDER, ROLES, themedPaint } from './layerGroups.js';
import type { GroupLayer, LevelLook } from './layerGroups.js';
import { levelOffsets, neighbours } from './stacked.js';
import type { FloorMode } from './stacked.js';

export type { FloorMode } from './stacked.js';

/** The map calls the multi-floor view needs beyond `MapLike`. A real `maplibre-gl` Map has all of them. */
export interface FloorMapLike extends MapLike {
  setCenterElevation?(elevation: number): unknown;
  setCenterClampedToGround?(clamped: boolean): unknown;
}

export interface FloorTransitionOptions {
  /** false switches in one frame. Default true. */
  animate?: boolean;
}

export interface FloorControllerOptions {
  /** Default `single`. */
  floorMode?: FloorMode;
  /** Show the level below, flat and faint, through the active level's voids. Default true. */
  ghostFloors?: boolean;
  /** Outline the level above. Default false. */
  ghostAbove?: boolean;
  /** Default `auto`: follow the OS reduced-motion setting. */
  motion?: MotionMode;
  motionTokens?: DeepPartial<MotionTokens>;
  /** Frame scheduler, for tests. Default `requestAnimationFrame`. */
  requestFrame?: (callback: (now: number) => void) => unknown;
}

type Handlers = {
  floorchange: Array<(event: { floorId: LevelId; previous: LevelId }) => void>;
  floormodechange: Array<(event: { mode: FloorMode }) => void>;
};
type Paint = Record<string, unknown>;
type FeatureList = Array<Feature>;

const EMPTY = { type: 'FeatureCollection', features: [] } as const;
const RIBBON_ID = 'wf-route-ribbon';
const OWN_SOURCES = [CONNECTOR_SOURCE_IDS.forms, CONNECTOR_SOURCE_IDS.icons, RIBBON_ID];
const SLIDE_ANCHOR = 'fill-extrusion-translate-anchor';

interface SourceLike {
  setData(data: unknown): unknown;
}

const collection = (features: FeatureList): unknown => ({ type: 'FeatureCollection', features });
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

/**
 * Draws a venue's levels as separate layer groups so a floor switch only changes layer-level opacity and translate
 * (no filter change, so no re-layout), shows the level below through voids, draws connectors as 3D forms, and can
 * stack every level vertically with the route as ribbons. Create it after `attachVenue` with the `cartography`
 * option; destroy it before the controller.
 */
export class FloorController {
  private readonly map: FloorMapLike;
  private readonly venue: Venue;
  private readonly tokens: MotionTokens;
  private readonly policy: MotionPolicy;
  private readonly easing: (t: number) => number;
  private readonly handlers: Handlers = { floorchange: [], floormodechange: [] };
  private readonly unsubscribe: Array<() => void> = [];
  private readonly applied = new Map<string, string>();
  private readonly groups: GroupLayer[] = [];
  private readonly connectorLayers: Array<{ id: string; levelId: LevelId; icon: boolean }> = [];
  private readonly markers: FloorChangeMarkers;
  private theme: WayfindTheme;
  private mode: FloorMode;
  private active: LevelId;
  private offsets: Map<LevelId, number>;
  private readonly looks = new Map<LevelId, LevelLook>();
  private animation: Animation | undefined;
  private settledPromise: Promise<void> = Promise.resolve();
  private animateNext = true;
  private labelOffset = 0;
  private route: RouteController | undefined;
  private routeOff: (() => void) | undefined;
  private destroyed = false;

  constructor(
    private readonly controller: VenueMapController,
    private readonly options: FloorControllerOptions = {},
  ) {
    const theme = controller.getActiveTheme();
    if (!theme) throw new Error('FloorController needs the cartography option');
    this.theme = theme;
    this.map = controller.map as FloorMapLike;
    this.venue = controller.venue;
    this.tokens = resolveMotionTokens(options.motionTokens);
    this.policy = new MotionPolicy(options.motion ?? 'auto');
    this.easing = cubicBezier(...this.tokens.easing.standard);
    this.mode = options.floorMode ?? 'single';
    this.active = controller.getLevel();
    this.offsets = levelOffsets(this.venue, this.mode, theme.elevation.floorSpacing);
    for (const [id, look] of this.targets()) this.looks.set(id, look);
    this.markers = new FloorChangeMarkers(controller, { onActivate: (id) => {
        this.setFloor(id).catch(() => undefined);
      }, altitudeOf: (id) => this.getAltitude(id) });
    if (!this.map.hasImage(iconImageId('elevator'))) registerIcons(this.map, theme);
    this.addGroups();
    this.addConnectors();
    this.addRibbon();
    controller.useLevelLayers(this.levelLayers());
    this.unsubscribe.push(
      controller.on('levelchange', ({ levelId, previous }) => this.onLevel(levelId, previous)),
      controller.on('themechange', ({ theme: next }) => this.onTheme(next)),
    );
    this.applyMode();
  }

  getFloor(): LevelId {
    return this.active;
  }

  getFloorMode(): FloorMode {
    return this.mode;
  }

  /** Metres from the ground to a level's floor in the current mode: pass it as a marker's `altitude`. */
  getAltitude(levelId: LevelId): number {
    return this.offsets.get(levelId) ?? 0;
  }

  /** Resolves when the running transition has finished. */
  settled(): Promise<void> {
    return this.settledPromise;
  }

  /** Switch the active level. Resolves when the transition ends. */
  setFloor(floorId: LevelId, options: FloorTransitionOptions = {}): Promise<void> {
    if (floorId === this.active) return this.settledPromise;
    this.animateNext = options.animate !== false;
    this.controller.setLevel(floorId);
    return this.settledPromise;
  }

  setFloorMode(mode: FloorMode, options: FloorTransitionOptions = {}): Promise<void> {
    if (mode === this.mode) return this.settledPromise;
    this.mode = mode;
    this.offsets = levelOffsets(this.venue, mode, this.theme.elevation.floorSpacing);
    this.applyMode();
    for (const handler of this.handlers.floormodechange.slice()) handler({ mode });
    return this.run(options.animate !== false, undefined);
  }

  /** Follow a route: floor-change markers, and the ribbon in the stacked view. */
  attachRoute(route: RouteController): void {
    this.routeOff?.();
    this.route = route;
    this.routeOff = route.onChange(() => this.onRouteChange());
    this.applyRouteVisibility();
    this.onRouteChange();
  }

  on(type: 'floorchange', handler: (event: { floorId: LevelId; previous: LevelId }) => void): () => void;
  on(type: 'floormodechange', handler: (event: { mode: FloorMode }) => void): () => void;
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
    this.animation?.cancel();
    this.routeOff?.();
    this.markers.clear();
    for (const off of this.unsubscribe) off();
    this.policy.dispose();
    const ids = [...this.groups.map((g) => g.id), ...this.connectorLayers.map((l) => l.id), RIBBON_ID];
    for (const id of ids.reverse()) if (this.map.getLayer(id)) this.map.removeLayer(id);
    for (const id of OWN_SOURCES) if (this.map.getSource(id)) this.map.removeSource(id);
    this.handlers.floorchange.length = 0;
    this.handlers.floormodechange.length = 0;
  }

  // ---- setup ----

  private get stacked(): boolean {
    return this.mode === 'stacked';
  }

  private stateOf(levelId: LevelId): { offset: number; stacked: boolean } {
    return { offset: this.offsets.get(levelId) ?? 0, stacked: this.stacked };
  }

  private addGroups(): void {
    const perLevel = this.venue.levels.map((level) => buildLevelGroup(this.theme, level.id, this.stateOf(level.id), this.looks.get(level.id) as LevelLook));
    for (const role of ROLE_ORDER) {
      const before = layerAfter(this.map, ROLES[role].anchor);
      for (const layers of perLevel) {
        const layer = layers.find((candidate) => candidate.role === role) as GroupLayer;
        this.map.addLayer(layer.spec, before);
        this.groups.push(layer);
        for (const [name, value] of Object.entries(layer.spec.paint as Paint)) this.applied.set(`${layer.id}|${name}`, JSON.stringify(value));
      }
    }
  }

  private addConnectors(): void {
    const { forms, icons } = this.connectorData();
    this.map.addSource(CONNECTOR_SOURCE_IDS.forms, { type: 'geojson', data: collection(forms) });
    this.map.addSource(CONNECTOR_SOURCE_IDS.icons, { type: 'geojson', data: collection(icons) });
    const before = layerAboveSlot('slot:connectors');
    const beforeId = before !== undefined && this.map.getLayer(before) ? before : undefined;
    for (const level of this.venue.levels) {
      const solid = (this.looks.get(level.id) as LevelLook).solid;
      const form = connectorFormLayer(this.theme, level.id, solid);
      Object.assign(form.paint as Paint, { [SLIDE_ANCHOR]: 'viewport', 'fill-extrusion-translate': [0, 0] });
      const icon = connectorIconLayer(this.theme, level.id, solid);
      for (const [spec, isIcon] of [[form, false], [icon, true]] as const) {
        this.map.addLayer(spec, beforeId);
        this.connectorLayers.push({ id: spec.id, levelId: level.id, icon: isIcon });
      }
    }
  }

  private addRibbon(): void {
    this.map.addSource(RIBBON_ID, { type: 'geojson', data: EMPTY });
    const before = layerAboveSlot('slot:connectors');
    this.map.addLayer({ id: RIBBON_ID, type: 'fill-extrusion', source: RIBBON_ID, paint: this.ribbonPaint() }, before !== undefined && this.map.getLayer(before) ? before : undefined);
  }

  private ribbonPaint(): Paint {
    const { route } = this.theme.color;
    return {
      'fill-extrusion-color': ['case', ['==', ['get', 'walked'], 1], route.walked, route.line],
      'fill-extrusion-base': ['get', 'base'],
      'fill-extrusion-height': ['get', 'top'],
      'fill-extrusion-vertical-gradient': false,
      'fill-extrusion-opacity': 1,
    };
  }

  private connectorData(): { forms: FeatureList; icons: FeatureList } {
    const { forms, icons } = connectorGeometry({ venue: this.venue, theme: this.theme, offsetOf: (id) => this.getAltitude(id), stacked: this.stacked });
    return { forms: [...forms], icons: [...icons] };
  }

  private levelLayers(): { hit: string[]; occluders: string[] } {
    const ids = CARTOGRAPHY_LAYER_IDS;
    const own = (id: string): string => groupLayerId(id, this.active);
    return { hit: CARTOGRAPHY_HIT_LAYERS.map(own), occluders: [ids.roof, ids.roofLod, ids.wall].map(own) };
  }

  // ---- looks ----

  /** The quality tier in force can switch ghost floors off (`low`). Read whenever the looks are worked out. */
  private tierAllowsGhosts(): boolean {
    return this.controller.getQualityTier?.() !== 'low';
  }

  /** What every level should show now: the active level whole, its neighbours as ghosts, or all levels dimmed when stacked. */
  private targets(): Map<LevelId, LevelLook> {
    const { opacity } = this.theme;
    const { below, above } = neighbours(this.venue, this.active);
    const wantBelow = !this.stacked && this.options.ghostFloors !== false && this.tierAllowsGhosts();
    const wantAbove = !this.stacked && this.options.ghostAbove === true;
    return new Map(
      this.venue.levels.map((level) => {
        const active = level.id === this.active;
        const solid = active || !this.stacked ? Number(active) : opacity.stackedInactive;
        return [level.id, { solid, below: Number(wantBelow && level.id === below), above: Number(wantAbove && level.id === above), slide: 0 }];
      }),
    );
  }

  private setPaint(id: string, name: string, value: unknown): void {
    const text = JSON.stringify(value);
    const key = `${id}|${name}`;
    if (this.applied.get(key) === text) return;
    this.applied.set(key, text);
    this.map.setPaintProperty(id, name, value);
  }

  private applyPaint(id: string, paint: Paint): void {
    if (!this.map.getLayer(id)) return;
    for (const [name, value] of Object.entries(paint)) this.setPaint(id, name, value);
  }

  /** Push the current looks to every layer; properties that did not change are skipped. */
  private applyLooks(): void {
    for (const layer of this.groups) {
      this.applyPaint(layer.id, lookPaint(layer.role, this.looks.get(layer.levelId) as LevelLook, this.stateOf(layer.levelId), this.theme));
    }
    for (const { id, levelId, icon } of this.connectorLayers) {
      const look = this.looks.get(levelId) as LevelLook;
      this.applyPaint(id, icon ? { 'icon-opacity': look.solid } : { 'fill-extrusion-opacity': look.solid, 'fill-extrusion-translate': [0, look.slide] });
    }
  }

  /** Push the paint that follows the theme and the level heights. */
  private applyThemed(): void {
    for (const layer of this.groups) this.applyPaint(layer.id, themedPaint(layer.role, this.theme, this.getAltitude(layer.levelId)));
    for (const { id, icon } of this.connectorLayers) if (!icon) this.applyPaint(id, { 'fill-extrusion-color': connectorColor(this.theme) });
    this.applyPaint(RIBBON_ID, this.ribbonPaint());
  }

  private frame(from: ReadonlyMap<LevelId, LevelLook>, to: ReadonlyMap<LevelId, LevelLook>, eased: number, travel: { previous: LevelId | undefined; slide: number }): void {
    for (const [levelId, target] of to) {
      const start = from.get(levelId) ?? target;
      this.looks.set(levelId, { solid: lerp(start.solid, target.solid, eased), below: lerp(start.below, target.below, eased), above: lerp(start.above, target.above, eased), slide: 0 });
    }
    this.slideLevels(eased, travel);
    this.applyLooks();
  }

  /** The incoming level starts off to one side and settles; the outgoing one drifts the other way as it fades. */
  private slideLevels(eased: number, { previous, slide }: { previous: LevelId | undefined; slide: number }): void {
    if (previous === undefined || slide === 0) return;
    const ordinal = (id: LevelId): number => this.venue.level(id)?.ordinal ?? 0;
    const direction = Math.sign(ordinal(this.active) - ordinal(previous));
    const incoming = this.looks.get(this.active);
    const outgoing = this.looks.get(previous);
    if (incoming) incoming.slide = direction * slide * (1 - eased);
    if (outgoing) outgoing.slide = -direction * slide * eased;
  }

  private run(withMotion: boolean, previous: LevelId | undefined): Promise<void> {
    this.animation?.cancel();
    const from = new Map([...this.looks].map(([id, look]) => [id, { ...look }]));
    const to = this.targets();
    const travel = { previous, slide: this.policy.reduced ? 0 : this.tokens.floorSlidePx };
    const running = animate({
      durationMs: withMotion ? this.tokens.duration.floor : 0,
      easing: this.easing,
      policy: this.policy,
      reducedMs: this.tokens.duration.reducedFade,
      ...(this.options.requestFrame ? { requestFrame: this.options.requestFrame } : {}),
      onFrame: (_progress, eased) => this.frame(from, to, eased, travel),
    });
    this.animation = running;
    this.settledPromise = running.finished.then((completed) => {
      if (completed) this.resetSlides();
    });
    return this.settledPromise;
  }

  private resetSlides(): void {
    for (const look of this.looks.values()) look.slide = 0;
    this.applyLooks();
  }

  // ---- events ----

  private onLevel(levelId: LevelId, previous: LevelId): void {
    this.active = levelId;
    const withMotion = this.animateNext;
    this.animateNext = true;
    this.controller.useLevelLayers(this.levelLayers());
    this.applyLabelHeight();
    this.applyCamera();
    for (const handler of this.handlers.floorchange.slice()) handler({ floorId: levelId, previous });
    this.run(withMotion, previous).catch(() => undefined);
  }

  private onTheme(next: WayfindTheme): void {
    this.theme = next;
    registerIcons(this.map, next);
    this.applyThemed();
    this.applyLooks();
    this.onRouteChange();
  }

  private onRouteChange(): void {
    this.refreshRibbon();
    this.markers.update(this.route?.getRoutes() ?? [], this.stacked);
  }

  // ---- mode ----

  /** Everything that depends on the mode and the level heights, applied at once. */
  private applyMode(): void {
    this.applyThemed();
    const { forms, icons } = this.connectorData();
    (this.map.getSource(CONNECTOR_SOURCE_IDS.forms) as SourceLike | undefined)?.setData(collection(forms));
    (this.map.getSource(CONNECTOR_SOURCE_IDS.icons) as SourceLike | undefined)?.setData(collection(icons));
    this.applyLabelHeight();
    this.applyRouteVisibility();
    this.applyCamera();
    this.onRouteChange();
  }

  private applyLabelHeight(): void {
    const offset = this.stacked ? this.getAltitude(this.active) : 0;
    if (offset === this.labelOffset) return;
    this.labelOffset = offset;
    const height = ['get', 'height'];
    for (const [key, id] of Object.entries(LABEL_LAYER_IDS)) {
      if (key !== 'blockers' && this.map.getLayer(id)) this.map.setLayoutProperty(id, 'symbol-height-offset', offset === 0 ? height : ['+', offset, height]);
    }
  }

  /** Route lines lie on the ground and cannot be raised, so the stacked view hides them and draws the ribbon instead. */
  private applyRouteVisibility(): void {
    for (const id of Object.values(ROUTE_LAYER_IDS)) {
      if (this.map.getLayer(id)) this.map.setLayoutProperty(id, 'visibility', this.stacked ? 'none' : 'visible');
    }
  }

  private applyCamera(): void {
    this.map.setCenterClampedToGround?.(!this.stacked);
    this.map.setCenterElevation?.(this.stacked ? this.getAltitude(this.active) : 0);
  }

  private refreshRibbon(): void {
    const source = this.map.getSource(RIBBON_ID) as SourceLike | undefined;
    if (!source) return;
    const routes = this.route?.getRoutes() ?? [];
    if (!this.stacked || routes.length === 0 || !this.route) {
      source.setData(EMPTY);
      return;
    }
    const plan = buildRoutePlan(routes, this.theme.route.cornerRadiusM);
    const features = routeRibbon(plan, this.route.getProgress(), { widthM: this.theme.route.ribbonWidthM, thicknessM: this.theme.elevation.slabM, offsetOf: (id) => this.getAltitude(id) });
    source.setData(collection(features));
  }
}

/** Create the multi-floor view for a controller that was attached with the `cartography` option. */
export function createFloorController(controller: VenueMapController, options?: FloorControllerOptions): FloorController {
  return new FloorController(controller, options);
}
