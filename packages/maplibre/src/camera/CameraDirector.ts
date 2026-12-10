import { buildManeuvers, formatManeuver } from '@wayfind-sdk/core';
import type { LngLat, Maneuver, Route, Space } from '@wayfind-sdk/core';
import { cubicBezier, peakSlope } from '../motion/easing.js';
import { MotionPolicy } from '../motion/policy.js';
import type { MotionMode } from '../motion/policy.js';
import { resolveMotionTokens } from '../motion/tokens.js';
import type { MotionTokens } from '../motion/tokens.js';
import type { DeepPartial } from '../theme/types.js';
import type { VenueMapController } from '../types.js';
import { blendBearing, unwrapBearing } from './bearing.js';
import { moveDuration } from './duration.js';
import { fitPoints, NO_PADDING } from './fit.js';
import type { Padding } from './fit.js';
import { applyControlInsets } from './insets.js';
import type { CameraMapLike } from './types.js';

export type StepView = 'step' | 'walking' | 'top';
type Curve = 'standard' | 'emphasized';

export interface CameraDirectorOptions {
  /** The map to move. Default: the controller's map, which must then be a real MapLibre map. */
  map?: CameraMapLike;
  motion?: DeepPartial<MotionTokens>;
  mode?: MotionMode;
  padding?: Padding;
}

interface Move { center: LngLat; zoom: number; bearing: number; pitch: number; baseMs: number; curve: Curve }
interface Plan { points: readonly LngLat[]; bearing: number; pitch: number; maxZoom: number; baseMs: number; curve: Curve }

const RAD = Math.PI / 180;
const WORLD = 512;

function ringsOf(space: Space): LngLat[] {
  const polygons = space.geometry.type === 'Polygon' ? [space.geometry.coordinates] : space.geometry.coordinates;
  return polygons.flatMap((rings) => (rings[0] ?? []).map((c): LngLat => [c[0] as number, c[1] as number]));
}

function mercatorY(lat: number): number {
  const sin = Math.sin(lat * RAD);
  return Math.log((1 + sin) / (1 - sin)) / 2;
}

/** Screen distance (CSS px) between two centres at `zoom`, in the flat Web Mercator plane. */
function screenDistance(a: { lng: number; lat: number }, b: LngLat, zoom: number): number {
  const scale = (WORLD * 2 ** zoom) / (2 * Math.PI);
  return Math.hypot((b[0] - a.lng) * RAD * scale, (mercatorY(b[1]) - mercatorY(a.lat)) * scale);
}

/**
 * Owns every camera move: one active move at a time, eased by the motion tokens, interruptible by a new
 * command or a user gesture, framed inside the padding at any pitch, and explicit about reduced motion.
 */
export class CameraDirector {
  readonly tokens: MotionTokens;
  readonly policy: MotionPolicy;
  private readonly map: CameraMapLike;
  private readonly curves: Record<Curve, (t: number) => number>;
  private readonly slopes: Record<Curve, number>;
  private padding: Padding;
  private generation = 0;
  private pending: (() => void) | undefined;
  private last: ((animate: boolean | undefined) => Promise<void>) | undefined;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private steps: Maneuver[] = [];
  private route: Route | undefined;

  constructor(
    private readonly controller: VenueMapController,
    options: CameraDirectorOptions = {},
  ) {
    this.map = options.map ?? (controller.map as unknown as CameraMapLike);
    this.tokens = resolveMotionTokens(options.motion);
    this.policy = new MotionPolicy(options.mode);
    this.curves = {
      standard: cubicBezier(...this.tokens.easing.standard),
      emphasized: cubicBezier(...this.tokens.easing.emphasized),
    };
    this.slopes = { standard: peakSlope(this.curves.standard), emphasized: peakSlope(this.curves.emphasized) };
    this.padding = options.padding ?? NO_PADDING;
    this.map.on('movestart', this.onMoveStart);
    this.map.on('moveend', this.onMoveEnd);
    applyControlInsets(this.map.getContainer(), this.padding);
  }

  setMotion(mode: MotionMode): void {
    this.policy.setMode(mode);
  }

  /** The route that `frameRoute` and `frameStep` read. */
  setRoute(route: Route | undefined): void {
    this.route = route;
    this.steps = route ? route.legs.flatMap((leg) => buildManeuvers(leg, this.controller.venue)) : [];
  }

  /** Debounced. Moves the map's control corners at once; re-runs the last framing call unless `reframe` is false. */
  setPadding(padding: Padding, options: { reframe?: boolean } = {}): void {
    this.padding = padding;
    applyControlInsets(this.map.getContainer(), padding);
    clearTimeout(this.timer);
    if (options.reframe === false || !this.last) return;
    this.timer = setTimeout(() => void this.recenter(), this.tokens.paddingDebounceMs);
  }

  frameVenue(options: { bearing?: number; animate?: boolean } = {}): Promise<void> {
    return this.remember(options.animate, () => {
      const [w, s, e, n] = this.controller.venue.bounds(this.controller.getLevel());
      return this.fit({
        points: [[w, s], [e, s], [e, n], [w, n]],
        bearing: options.bearing ?? this.map.getBearing(),
        pitch: this.tokens.camera.overview.pitch,
        maxZoom: this.tokens.camera.step.maxZoom,
        baseMs: this.tokens.duration.overview,
        curve: 'emphasized',
      });
    });
  }

  frameUnit(unitId: string, options: { animate?: boolean } = {}): Promise<void> {
    const space = this.controller.venue.space(unitId);
    if (!space) return Promise.reject(new RangeError(`Unknown unit: ${unitId}`));
    return this.remember(options.animate, () => {
      this.controller.setLevel(space.levelId);
      return this.fit({
        points: ringsOf(space),
        bearing: this.map.getBearing(),
        pitch: this.map.getPitch(),
        maxZoom: this.tokens.camera.unit.maxZoom,
        baseMs: this.tokens.duration.focus,
        curve: 'emphasized',
      });
    });
  }

  frameRoute(options: { bearing?: number; animate?: boolean } = {}): Promise<void> {
    const { route } = this;
    if (!route) return Promise.reject(new Error('frameRoute needs setRoute first'));
    return this.remember(options.animate, () => {
      const level = this.controller.getLevel();
      const segments = route.legs.flatMap((leg) => leg.segments);
      const onLevel = segments.filter((segment) => segment.levelId === level);
      return this.fit({
        points: (onLevel.length > 0 ? onLevel : segments).flatMap((segment) => segment.coordinates),
        bearing: options.bearing ?? this.map.getBearing(),
        pitch: this.tokens.camera.overview.pitch,
        maxZoom: this.tokens.camera.step.maxZoom,
        baseMs: this.tokens.duration.overview,
        curve: 'emphasized',
      });
    });
  }

  frameStep(stepIndex: number, options: { view?: StepView; animate?: boolean } = {}): Promise<void> {
    const step = this.steps[stepIndex];
    if (!step) return Promise.reject(new RangeError(`Step ${stepIndex} is out of range (0..${this.steps.length - 1})`));
    this.controller.announceStep(stepIndex, this.steps.length, formatManeuver(step, { venue: this.controller.venue }));
    return this.remember(options.animate, () => this.fit(this.stepPlan(stepIndex, step, options.view ?? 'step')));
  }

  zoomBy(delta: number): Promise<void> {
    return this.run(undefined, () => ({
      center: this.centre(),
      zoom: this.map.getZoom() + delta,
      bearing: this.map.getBearing(),
      pitch: this.map.getPitch(),
      baseMs: this.tokens.duration.zoomStep,
      curve: 'standard',
    }));
  }

  /** Repeat the last framing call, animated, for example after the user has panned away. */
  recenter(): Promise<void> {
    return this.last ? this.last(undefined) : Promise.resolve();
  }

  destroy(): void {
    this.cancel();
    clearTimeout(this.timer);
    this.map.off('movestart', this.onMoveStart);
    this.map.off('moveend', this.onMoveEnd);
    this.policy.dispose();
    this.last = undefined;
  }

  // ---- planning ----

  private stepPlan(index: number, step: Maneuver, view: StepView): Plan {
    const level = step.at.levelId;
    this.controller.setLevel(level);
    const next = this.steps[index + 1];
    const points = next?.at.levelId === level ? [step.at.position, next.at.position] : [step.at.position];
    const before = step.bearingBeforeDeg ?? step.bearingAfterDeg ?? this.map.getBearing();
    const bearing = view === 'top' ? 0 : blendBearing(before, step.bearingAfterDeg ?? before, this.tokens.anticipation);
    const { camera, duration } = this.tokens;
    if (view === 'walking') return { points, bearing, pitch: camera.walking.pitch, maxZoom: camera.walking.zoom, baseMs: duration.walking, curve: 'standard' };
    const pitch = view === 'top' ? 0 : camera.step.pitch;
    return { points, bearing, pitch, maxZoom: camera.step.maxZoom, baseMs: duration.step, curve: 'standard' };
  }

  private fit(plan: Plan): Move {
    const container = this.map.getContainer();
    const pitch = Math.min(plan.pitch, this.map.getMaxPitch());
    const { center, zoom } = fitPoints(plan.points, {
      viewport: { width: container.clientWidth, height: container.clientHeight },
      padding: this.padding,
      bearing: plan.bearing,
      pitch,
      maxZoom: plan.maxZoom,
    });
    return { center, zoom, bearing: unwrapBearing(this.map.getBearing(), plan.bearing), pitch, baseMs: plan.baseMs, curve: plan.curve };
  }

  private centre(): LngLat {
    const { lng, lat } = this.map.getCenter();
    return [lng, lat];
  }

  // ---- running ----

  private remember(animate: boolean | undefined, build: () => Move): Promise<void> {
    this.last = (override) => this.run(override, build);
    return this.last(animate);
  }

  /** Cancel what is running, wait for the map's first idle, then make the move unless a newer command arrived. */
  private async run(animate: boolean | undefined, build: () => Move): Promise<void> {
    this.cancel();
    this.map.stop();
    const id = this.generation;
    await this.controller.ready;
    if (id === this.generation) await this.execute(build(), animate !== false);
  }

  private execute(move: Move, animate: boolean): Promise<void> {
    const { map } = this;
    const options = { center: [...move.center], zoom: move.zoom, bearing: move.bearing, pitch: move.pitch, padding: this.padding, essential: true };
    if (!animate || this.policy.reduced) {
      map.jumpTo(options);
      return Promise.resolve();
    }
    const container = map.getContainer();
    const duration = moveDuration(
      {
        base: move.baseMs,
        distancePx: screenDistance(map.getCenter(), move.center, map.getZoom()),
        viewportDiagonalPx: Math.hypot(container.clientWidth, container.clientHeight),
        bearingChangeDeg: move.bearing - map.getBearing(),
        zoomChange: move.zoom - map.getZoom(),
        peakSlope: this.slopes[move.curve],
      },
      this.tokens,
    );
    map.stop();
    return new Promise<void>((resolve) => {
      this.pending = resolve;
      map.easeTo({ ...options, duration, easing: this.curves[move.curve] });
    });
  }

  private cancel(): void {
    this.generation += 1;
    this.settle();
  }

  private settle(): void {
    const resolve = this.pending;
    this.pending = undefined;
    resolve?.();
  }

  private readonly onMoveStart = (event: { originalEvent?: unknown }): void => {
    if (event?.originalEvent !== undefined) this.cancel();
  };

  private readonly onMoveEnd = (): void => this.settle();
}

/** Create the director for a controller. Call `destroy()` before the map goes away. */
export function attachCamera(controller: VenueMapController, options?: CameraDirectorOptions): CameraDirector {
  return new CameraDirector(controller, options);
}
