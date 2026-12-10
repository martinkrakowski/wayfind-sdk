import { boundsOf } from '@wayfind-sdk/core';
import type { FeatureId, LevelId, LngLat, Maneuver, Route } from '@wayfind-sdk/core';
import type { CameraOptions, VenueMapController } from './types.js';

type Bounds = [[number, number], [number, number]];

const DEFAULT_DURATION_MS = 600;
const DEFAULT_MAX_ZOOM = 20;
const HEADS_UP_MAX_ZOOM = 20.5;
const WALKING_ZOOM = 21.5;
const DEFAULT_WALKING_PITCH = 60;

function toBounds(coords: readonly LngLat[]): Bounds | undefined {
  if (coords.length === 0) return undefined;
  const [w, s, e, n] = boundsOf(coords);
  return [
    [w, s],
    [e, n],
  ];
}

function prefersReducedMotion(): boolean {
  return globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true;
}

function durationOf(options: CameraOptions): number {
  const reduced = options.reducedMotion ?? prefersReducedMotion();
  if (reduced) return 0;
  return options.durationMs ?? DEFAULT_DURATION_MS;
}

function fitOptions(options: CameraOptions, maxZoom: number, bearing?: number): Record<string, unknown> {
  const out: Record<string, unknown> = { maxZoom: options.maxZoom ?? maxZoom, duration: durationOf(options) };
  if (options.padding !== undefined) out.padding = options.padding;
  const b = bearing ?? options.bearingDeg;
  if (b !== undefined) out.bearing = b;
  if (options.pitchDeg !== undefined) out.pitch = options.pitchDeg;
  return out;
}

/** Bounds of the route's segments on `levelId`, or of the whole route. Undefined when nothing matches. */
export function routeBounds(route: Route, levelId?: LevelId): Bounds | undefined {
  const coords: LngLat[] = [];
  for (const leg of route.legs) {
    for (const segment of leg.segments) {
      if (levelId === undefined || segment.levelId === levelId) coords.push(...segment.coordinates);
    }
  }
  return toBounds(coords);
}

export function fitRoute(
  controller: VenueMapController,
  route: Route,
  options: CameraOptions & { levelId?: LevelId } = {},
): void {
  const levelId = options.levelId ?? controller.getLevel();
  const bounds = routeBounds(route, levelId) ?? routeBounds(route);
  if (!bounds) return;
  controller.map.fitBounds(bounds, fitOptions(options, DEFAULT_MAX_ZOOM));
}

function featureCoords(controller: VenueMapController, id: FeatureId, levelId: LevelId): LngLat[] {
  const { venue } = controller;
  const space = venue.space(id);
  if (space) {
    if (space.levelId !== levelId) return [];
    const polygons = space.geometry.type === 'Polygon' ? [space.geometry.coordinates] : space.geometry.coordinates;
    return polygons.flatMap((rings) => (rings[0] ?? []).map((c) => [c[0] as number, c[1] as number] as LngLat));
  }
  const point = venue.pointOf(id);
  return point && point.levelId === levelId ? [point.position] : [];
}

/** Fit the current level's view to the given features. Unknown IDs are ignored. */
export function fitFeatures(controller: VenueMapController, ids: readonly FeatureId[], options: CameraOptions = {}): void {
  const levelId = controller.getLevel();
  const bounds = toBounds(ids.flatMap((id) => featureCoords(controller, id, levelId)));
  if (!bounds) return;
  controller.map.fitBounds(bounds, fitOptions(options, DEFAULT_MAX_ZOOM));
}

/** Move the camera to a manoeuvre: `heads-up` frames its neighbours, `walking` eases in close. */
export function focusManeuver(
  controller: VenueMapController,
  maneuvers: readonly Maneuver[],
  index: number,
  options: CameraOptions & { mode?: 'heads-up' | 'walking' } = {},
): void {
  const current = maneuvers[index];
  if (!Number.isInteger(index) || !current) {
    throw new RangeError(`Maneuver index ${index} is out of range (0..${maneuvers.length - 1})`);
  }
  const levelId = current.at.levelId;
  controller.setLevel(levelId);
  const bearing = options.bearingDeg ?? current.bearingBeforeDeg ?? current.bearingAfterDeg ?? 0;
  if (options.mode === 'walking') {
    const pitch = Math.min(options.pitchDeg ?? DEFAULT_WALKING_PITCH, controller.map.getMaxPitch());
    const eased: Record<string, unknown> = {
      center: [current.at.position[0], current.at.position[1]],
      zoom: WALKING_ZOOM,
      bearing,
      pitch,
      duration: durationOf(options),
    };
    if (options.padding !== undefined) eased.padding = options.padding;
    controller.map.easeTo(eased);
    return;
  }
  const near = [maneuvers[index - 1], current, maneuvers[index + 1]];
  const coords = near.flatMap((m) => (m && m.at.levelId === levelId ? [m.at.position] : []));
  const bounds = toBounds(coords);
  if (bounds) controller.map.fitBounds(bounds, fitOptions(options, HEADS_UP_MAX_ZOOM, bearing));
}
