import { buildManeuvers } from '@wayfind-sdk/core';
import type { Route } from '@wayfind-sdk/core';
import { layerAboveSlot } from '../style/order.js';
import type { WayfindTheme } from '../theme/types.js';
import type { MapLike, VenueMapController } from '../types.js';
import { CHEVRON_IMAGE_ID, CHEVRON_PIXEL_RATIO, drawChevron } from './chevron.js';
import type { ChevronImage } from './chevron.js';
import { buildRoutePlan, legOffsetToFraction, progressToLeg, sliceAlong } from './geometry.js';
import type { RoutePlan } from './geometry.js';
import { buildRouteLayers, ROUTE_LAYER_IDS, ROUTE_SOURCE_IDS, routeFilters, routePaint, sheenGradient } from './layers.js';
import type { RouteLayerKey, RouteLookState } from './layers.js';
import { tween } from './motion.js';
import type { FrameRequest } from './motion.js';
import { applyUnitHeightCap } from './navHeight.js';

/** The map calls the route needs beyond `MapLike`. A real `maplibre-gl` Map has all of them. */
export interface RouteMapLike extends MapLike {
  addImage(id: string, image: ChevronImage, options?: { pixelRatio?: number }): unknown;
  updateImage(id: string, image: ChevronImage): unknown;
  hasImage(id: string): boolean;
  removeImage(id: string): unknown;
}

export interface RouteDrawOptions {
  /** Progress over the whole route, 0..1. Default 0. */
  progress?: number;
  /** Direction chevrons on the remaining part. Default true. */
  showChevrons?: boolean;
  /** false hides the walked/remaining distinction. Default true. */
  showWalked?: boolean;
  /** A moving highlight along the remaining part. Default `theme.route.sheen`; always off under reduced motion. */
  sheen?: boolean;
}

export interface RouteProgressOptions {
  animate?: boolean;
  durationMs?: number;
}

export interface RouteControllerOptions {
  /** Default: the prefers-reduced-motion media query when available, else false. */
  reducedMotion?: boolean;
  frame?: FrameRequest;
  cancelFrame?: (handle: number) => void;
  /** Draw the chevron tile. Default: a canvas. Return null to run without chevrons. */
  drawChevron?: (theme: WayfindTheme) => ChevronImage | null;
}

// Motion lengths for behaviour that is not a camera move; the camera's own durations belong to the motion director.
const PROGRESS_MS = 600;
const NAV_HEIGHT_MS = 400;
const NAV_HEIGHT_STEP_MS = 80;
const SHEEN_PERIOD_MS = 2400;
const SHEEN_FRAME_MS = 33;

type Feature = GeoJSON.Feature<GeoJSON.LineString>;
const EMPTY: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: [] };
const clamp01 = (value: number): number => Math.min(1, Math.max(0, Number.isNaN(value) ? 0 : value));

interface GeoJsonSourceLike {
  setData(data: GeoJSON.FeatureCollection): unknown;
}

function prefersReducedMotion(): boolean {
  return globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true;
}

/** Draws a route on the 3D map: under the blocks, with an x-ray copy above, progress, chevrons and optional sheen. */
export class RouteController {
  private theme: WayfindTheme;
  private readonly map: RouteMapLike;
  private readonly reduced: boolean;
  private readonly frame: FrameRequest;
  private readonly cancelFrame: (handle: number) => void;
  private readonly unsubscribe: Array<() => void> = [];
  private readonly hasChevrons: boolean;
  private readonly look: RouteLookState;
  private plan: RoutePlan | null = null;
  private routes: readonly Route[] = [];
  private stepFractions: number[] | undefined;
  private fraction = 0;
  private navCap: number;
  private cancelProgress: (() => void) | undefined;
  private cancelNav: (() => void) | undefined;
  private sheenHandle: number | undefined;
  private lastSheen = 0;
  private destroyed = false;
  private readonly changeListeners = new Set<() => void>();

  constructor(
    private readonly controller: VenueMapController,
    private readonly options: RouteControllerOptions = {},
  ) {
    const theme = controller.getActiveTheme();
    if (!theme) throw new Error('RouteController needs the cartography option');
    this.theme = theme;
    this.map = controller.map as RouteMapLike;
    this.reduced = options.reducedMotion ?? prefersReducedMotion();
    this.frame = options.frame ?? ((cb) => globalThis.requestAnimationFrame(cb));
    this.cancelFrame = options.cancelFrame ?? ((handle) => globalThis.cancelAnimationFrame(handle));
    this.navCap = theme.elevation.unitHeight;
    this.look = { levelId: controller.getLevel(), activeSegment: 0, activeFraction: 0, showWalked: true, sheenAt: -1, showChevrons: true };
    this.hasChevrons = this.registerChevron();
    this.addSourcesAndLayers();
    this.unsubscribe.push(
      controller.on('levelchange', ({ levelId }) => this.onLevel(levelId)),
      controller.on('themechange', ({ theme: next }) => this.onTheme(next)),
    );
  }

  /** Draw a route, or several drawn as one continuous route. Replaces any route on show. */
  showRoute(route: Route | readonly Route[], options: RouteDrawOptions = {}): void {
    if (this.destroyed) return;
    this.stopMotion();
    this.routes = Array.isArray(route) ? route : [route as Route];
    this.plan = buildRoutePlan(this.routes, this.theme.route.cornerRadiusM);
    this.stepFractions = undefined;
    this.look.showWalked = options.showWalked ?? true;
    this.look.showChevrons = options.showChevrons ?? true;
    this.look.sheenAt = (options.sheen ?? this.theme.route.sheen) && !this.reduced ? 0 : -1;
    this.setSource(ROUTE_SOURCE_IDS.line, this.lineFeatures());
    this.renderProgress(clamp01(options.progress ?? 0), true);
    this.replayPaints(['sheen', 'chevrons']);
    this.animateNavHeight(this.theme.elevation.navUnitHeight);
    this.startSheen();
    this.emitChange();
  }

  /** Move the walked/remaining boundary to a fraction of the whole route. */
  setRouteProgress(fraction: number, options: RouteProgressOptions = {}): void {
    if (this.destroyed || !this.plan) return;
    this.cancelProgressTween();
    const target = clamp01(fraction);
    const duration = options.durationMs ?? PROGRESS_MS;
    if (options.animate === false || this.reduced || duration <= 0 || target === this.fraction) {
      this.renderProgress(target, true);
      return;
    }
    this.cancelProgress = tween({
      from: this.fraction,
      to: target,
      durationMs: duration,
      frame: this.frame,
      cancelFrame: this.cancelFrame,
      onUpdate: (value) => this.renderProgress(value, false),
      onDone: () => {
        this.cancelProgress = undefined;
        this.renderProgress(target, true);
      },
    });
  }

  /** Move the boundary to the start of a step. Steps are the manoeuvres of every leg, in order; an index out of range is clamped. */
  setRouteProgressToStep(stepIndex: number, options: { animate?: boolean } = {}): void {
    const fractions = this.stepFractionsOf();
    const last = fractions.length - 1;
    if (last < 0) return;
    const index = Math.min(last, Math.max(0, Math.trunc(stepIndex)));
    this.setRouteProgress(fractions[index] ?? 0, options);
  }

  /** Progress as last drawn, 0..1. */
  getProgress(): number {
    return this.fraction;
  }

  clearRoute(): void {
    if (this.destroyed) return;
    this.stopMotion();
    this.plan = null;
    this.routes = [];
    this.stepFractions = undefined;
    this.fraction = 0;
    this.look.activeSegment = 0;
    this.look.activeFraction = 0;
    this.look.sheenAt = -1;
    this.setSource(ROUTE_SOURCE_IDS.line, []);
    this.setSource(ROUTE_SOURCE_IDS.remaining, []);
    this.replayPaints(['casing', 'solid', 'line', 'sheen']);
    this.applyFilters();
    this.animateNavHeight(this.theme.elevation.unitHeight);
    this.emitChange();
  }

  /** The routes on show, in order; empty when none. */
  getRoutes(): readonly Route[] {
    return this.routes;
  }

  /** Call `listener` after a route is shown or cleared and when progress settles. Returns the unsubscribe function. */
  onChange(listener: () => void): () => void {
    this.changeListeners.add(listener);
    return () => this.changeListeners.delete(listener);
  }

  destroy(): void {
    if (this.destroyed) return;
    this.stopMotion();
    this.destroyed = true;
    this.changeListeners.clear();
    for (const off of this.unsubscribe) off();
    this.unsubscribe.length = 0;
    applyUnitHeightCap(this.map, this.theme, this.theme.elevation.unitHeight);
    for (const id of Object.values(ROUTE_LAYER_IDS)) if (this.map.getLayer(id)) this.map.removeLayer(id);
    for (const id of Object.values(ROUTE_SOURCE_IDS)) if (this.map.getSource(id)) this.map.removeSource(id);
    if (this.hasChevrons && this.map.hasImage(CHEVRON_IMAGE_ID)) this.map.removeImage(CHEVRON_IMAGE_ID);
  }

  // ---- setup ----

  private registerChevron(): boolean {
    const image = (this.options.drawChevron ?? drawChevron)(this.theme);
    if (!image) return false;
    if (this.map.hasImage(CHEVRON_IMAGE_ID)) this.map.updateImage(CHEVRON_IMAGE_ID, image);
    else this.map.addImage(CHEVRON_IMAGE_ID, image, { pixelRatio: CHEVRON_PIXEL_RATIO });
    return true;
  }

  private addSourcesAndLayers(): void {
    this.map.addSource(ROUTE_SOURCE_IDS.line, { type: 'geojson', data: EMPTY, lineMetrics: true });
    this.map.addSource(ROUTE_SOURCE_IDS.remaining, { type: 'geojson', data: EMPTY });
    const { under, over } = buildRouteLayers(this.theme, this.look, { chevrons: this.hasChevrons });
    const underBefore = this.existingLayer(layerAboveSlot('slot:route-under'));
    const overBefore = this.existingLayer(layerAboveSlot('slot:route-over'));
    for (const layer of under) this.map.addLayer(layer, underBefore);
    for (const layer of over) this.map.addLayer(layer, overBefore);
  }

  private existingLayer(id: string | undefined): string | undefined {
    return id !== undefined && this.map.getLayer(id) ? id : undefined;
  }

  // ---- drawing ----

  private lineFeatures(): Feature[] {
    return (this.plan?.segments ?? [])
      .filter((s) => s.coordinates.length >= 2)
      .map((s) => ({
        type: 'Feature',
        geometry: { type: 'LineString', coordinates: s.coordinates.map((c) => [c[0], c[1]]) },
        properties: { seg: s.index, levelId: s.levelId, legIndex: s.legIndex },
      }));
  }

  /** The parts of every segment not yet walked, for the chevron layer. */
  private remainingFeatures(): Feature[] {
    const features: Feature[] = [];
    for (const s of this.plan?.segments ?? []) {
      if (s.index < this.look.activeSegment) continue;
      const from = s.index === this.look.activeSegment && this.look.showWalked ? this.look.activeFraction * s.lengthM : 0;
      const coordinates = sliceAlong(s.coordinates, from, s.lengthM);
      if (coordinates.length < 2) continue;
      features.push({
        type: 'Feature',
        geometry: { type: 'LineString', coordinates: coordinates.map((c) => [c[0], c[1]]) },
        properties: { seg: s.index, levelId: s.levelId, legIndex: s.legIndex },
      });
    }
    return features;
  }

  private setSource(id: string, features: Feature[]): void {
    const source = this.map.getSource(id) as GeoJsonSourceLike | undefined;
    source?.setData(features.length === 0 ? EMPTY : { type: 'FeatureCollection', features });
  }

  /** Draw progress. Only the paint of the active line changes per frame; the chevrons are re-sliced once, when `settled`. */
  private renderProgress(fraction: number, settled: boolean): void {
    if (!this.plan) return;
    this.fraction = fraction;
    const position = progressToLeg(this.plan, fraction);
    const moved = position.segmentIndex !== this.look.activeSegment;
    this.look.activeSegment = position.segmentIndex;
    this.look.activeFraction = position.segmentFraction;
    if (moved || settled) this.applyFilters();
    if (moved || settled) this.replayPaints(['casing', 'solid']);
    this.map.setPaintProperty(ROUTE_LAYER_IDS.line, 'line-gradient', routePaint(this.theme, this.look).line['line-gradient']);
    if (settled) {
      this.setSource(ROUTE_SOURCE_IDS.remaining, this.remainingFeatures());
      this.emitChange();
    }
  }

  private emitChange(): void {
    for (const listener of Array.from(this.changeListeners)) listener();
  }

  private applyFilters(): void {
    const filters = routeFilters(this.look);
    for (const key of Object.keys(filters) as RouteLayerKey[]) {
      if (this.map.getLayer(ROUTE_LAYER_IDS[key])) this.map.setFilter(ROUTE_LAYER_IDS[key], filters[key]);
    }
  }

  private replayPaints(keys: readonly RouteLayerKey[]): void {
    const paint = routePaint(this.theme, this.look);
    for (const key of keys) {
      const id = ROUTE_LAYER_IDS[key];
      if (!this.map.getLayer(id)) continue;
      for (const [name, value] of Object.entries(paint[key])) this.map.setPaintProperty(id, name, value);
    }
  }

  // ---- events ----

  private onLevel(levelId: string): void {
    this.look.levelId = levelId;
    this.applyFilters();
  }

  private onTheme(next: WayfindTheme): void {
    this.theme = next;
    if (this.hasChevrons) this.registerChevron();
    this.replayPaints(Object.keys(ROUTE_LAYER_IDS) as RouteLayerKey[]);
    if (this.navCap < next.elevation.unitHeight) applyUnitHeightCap(this.map, next, this.navCap);
  }

  // ---- steps ----

  private stepFractionsOf(): number[] {
    if (!this.plan) return [];
    const plan = this.plan;
    this.stepFractions ??= this.routes
      .flatMap((route) => route.legs)
      .flatMap((leg, legIndex) => buildManeuvers(leg, this.controller.venue).map((m) => legOffsetToFraction(plan, legIndex, m.offsetM)));
    return this.stepFractions;
  }

  // ---- motion ----

  private cancelProgressTween(): void {
    this.cancelProgress?.();
    this.cancelProgress = undefined;
  }

  private stopMotion(): void {
    this.cancelProgressTween();
    this.cancelNav?.();
    this.cancelNav = undefined;
    if (this.sheenHandle !== undefined) this.cancelFrame(this.sheenHandle);
    this.sheenHandle = undefined;
  }

  private animateNavHeight(target: number): void {
    this.cancelNav?.();
    const from = this.navCap;
    const apply = (cap: number): void => {
      this.navCap = cap;
      applyUnitHeightCap(this.map, this.theme, cap);
    };
    if (this.reduced || from === target) {
      apply(target);
      return;
    }
    this.cancelNav = tween({
      from,
      to: target,
      durationMs: NAV_HEIGHT_MS,
      minIntervalMs: NAV_HEIGHT_STEP_MS,
      frame: this.frame,
      cancelFrame: this.cancelFrame,
      onUpdate: apply,
      onDone: () => {
        this.cancelNav = undefined;
      },
    });
  }

  private startSheen(): void {
    if (this.look.sheenAt < 0) return;
    const step = (time: number): void => {
      if (this.destroyed || !this.plan || this.look.sheenAt < 0) {
        this.sheenHandle = undefined;
        return;
      }
      if (time - this.lastSheen >= SHEEN_FRAME_MS) {
        this.lastSheen = time;
        this.look.sheenAt = (time % SHEEN_PERIOD_MS) / SHEEN_PERIOD_MS;
        this.map.setPaintProperty(ROUTE_LAYER_IDS.sheen, 'line-gradient', sheenGradient(this.theme.color.route.chevron, this.look.sheenAt));
      }
      this.sheenHandle = this.frame(step);
    };
    this.sheenHandle = this.frame(step);
  }
}

/** Create the route renderer for a controller that was attached with the `cartography` option. */
export function createRouteController(controller: VenueMapController, options?: RouteControllerOptions): RouteController {
  return new RouteController(controller, options);
}
