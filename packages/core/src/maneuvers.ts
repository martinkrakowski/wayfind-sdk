import { bearingDeg, distanceM, distanceToPolygonM, lineLengthM, turnAngleDeg } from './geo.js';
import type {
  FeatureId,
  LandmarkRef,
  LngLat,
  Maneuver,
  ManeuverOptions,
  RouteLeg,
  RouteSegment,
  TurnDirection,
  Venue,
  VenuePoint,
} from './types.js';

const MIN_STEP_M = 0.05;
const STRAIGHT_DEG = 2;
/** A turn this close to the previous one is announced as "Then turn ...". */
const THEN_GAP_M = 15;

interface PathPoint {
  readonly position: LngLat;
  /** Metres from the start of the segment along the original coordinates. */
  readonly offsetM: number;
}

interface Settings {
  readonly minTurnDeg: number;
  readonly minLegM: number;
  readonly landmarkRadiusM: number;
  readonly excluded: ReadonlySet<FeatureId>;
}

function withOffsets(coords: readonly LngLat[]): PathPoint[] {
  const out: PathPoint[] = [];
  let total = 0;
  coords.forEach((position, i) => {
    if (i > 0) total += distanceM(coords[i - 1] as LngLat, position);
    out.push({ position, offsetM: total });
  });
  return out;
}

function dropCloseDuplicates(points: readonly PathPoint[]): PathPoint[] {
  const kept: PathPoint[] = [];
  points.forEach((point, i) => {
    const prev = kept[kept.length - 1];
    if (prev === undefined || distanceM(prev.position, point.position) >= MIN_STEP_M) {
      kept.push(point);
    } else if (i === points.length - 1 && kept.length > 1) {
      kept[kept.length - 1] = point; // the end point always survives
    }
  });
  return kept;
}

function bearingBetween(a: PathPoint, b: PathPoint): number {
  return bearingDeg(a.position, b.position);
}

function dropStraightVertices(points: readonly PathPoint[]): PathPoint[] {
  const kept: PathPoint[] = [];
  points.forEach((point, i) => {
    const prev = kept[kept.length - 1];
    const next = points[i + 1];
    if (prev === undefined || next === undefined) {
      kept.push(point);
      return;
    }
    const angle = turnAngleDeg(bearingBetween(prev, point), bearingBetween(point, next));
    if (Math.abs(angle) >= STRAIGHT_DEG) kept.push(point);
  });
  return kept;
}

function cleanPath(coords: readonly LngLat[]): PathPoint[] {
  return dropStraightVertices(dropCloseDuplicates(withOffsets(coords)));
}

function directionOf(angleDeg: number): TurnDirection {
  const size = Math.abs(angleDeg);
  const left = angleDeg < 0;
  if (size >= 170) return 'u-turn';
  if (size < 45) return left ? 'slight-left' : 'slight-right';
  if (size < 135) return left ? 'left' : 'right';
  return left ? 'sharp-left' : 'sharp-right';
}

function spaceName(venue: Venue, spaceId: FeatureId): LandmarkRef['name'] | undefined {
  return venue.occupantsOfSpace(spaceId)[0]?.name ?? venue.space(spaceId)?.name;
}

function findLandmark(venue: Venue, at: VenuePoint, settings: Settings): LandmarkRef | undefined {
  let best: LandmarkRef | undefined;
  for (const space of venue.spacesOnLevel(at.levelId)) {
    if (space.category !== 'unit' && space.category !== 'restroom') continue;
    if (settings.excluded.has(space.id)) continue;
    const name = spaceName(venue, space.id);
    if (name === undefined) continue;
    const dist = distanceToPolygonM(at.position, space.geometry);
    if (dist > settings.landmarkRadiusM) continue;
    const better =
      best === undefined || dist < best.distanceM || (dist === best.distanceM && space.id < best.spaceId);
    if (better) best = { spaceId: space.id, name, distanceM: dist };
  }
  return best;
}

function excludedSpaces(leg: RouteLeg, venue: Venue, extra: readonly FeatureId[]): Set<FeatureId> {
  const ids = new Set<FeatureId>(extra);
  for (const featureId of [leg.origin.featureId, leg.destination.featureId]) {
    if (featureId === undefined) continue;
    const entity = venue.get(featureId);
    if (entity?.kind === 'space') ids.add(entity.id);
    else if (entity?.kind === 'occupant') entity.spaceIds.forEach((id) => ids.add(id));
  }
  return ids;
}

/** Ends of the turn group that starts at interior vertex `start`. */
function groupEnd(path: readonly PathPoint[], start: number, minLegM: number): number {
  let end = start;
  while (end + 2 < path.length) {
    const here = path[end] as PathPoint;
    const next = path[end + 1] as PathPoint;
    if (next.offsetM - here.offsetM >= minLegM) break;
    end++;
  }
  return end;
}

interface Emitter {
  readonly out: Maneuver[];
  push(build: (distanceBeforeM: number, offsetM: number) => Maneuver, offsetM: number): void;
}

function makeEmitter(): Emitter {
  const out: Maneuver[] = [];
  return {
    out,
    push(build, offsetM) {
      const prev = out[out.length - 1];
      out.push(build(prev === undefined ? 0 : offsetM - prev.offsetM, offsetM));
    },
  };
}

function emitTurns(
  segment: RouteSegment,
  baseM: number,
  venue: Venue,
  settings: Settings,
  emitter: Emitter,
): void {
  const path = cleanPath(segment.coordinates);
  let i = 1;
  while (i < path.length - 1) {
    const end = groupEnd(path, i, settings.minLegM);
    const first = path[i] as PathPoint;
    const bearingIn = bearingBetween(path[i - 1] as PathPoint, first);
    const bearingOut = bearingBetween(path[end] as PathPoint, path[end + 1] as PathPoint);
    const angle = turnAngleDeg(bearingIn, bearingOut);
    if (Math.abs(angle) >= settings.minTurnDeg) {
      const at: VenuePoint = { position: first.position, levelId: segment.levelId };
      const landmark = findLandmark(venue, at, settings);
      emitter.push((distanceBeforeM, offsetM) => {
        const prev = emitter.out[emitter.out.length - 1];
        const repeated =
          landmark !== undefined && prev?.type === 'turn' && prev.landmark?.spaceId === landmark.spaceId;
        return {
          type: 'turn',
          at,
          distanceBeforeM,
          offsetM,
          bearingBeforeDeg: bearingIn,
          bearingAfterDeg: bearingOut,
          direction: directionOf(angle),
          angleDeg: angle,
          ...(landmark && !repeated ? { landmark } : {}),
          ...(repeated && distanceBeforeM <= THEN_GAP_M ? { followsTurn: true as const } : {}),
        };
      }, baseM + first.offsetM);
    }
    i = end + 1;
  }
}

function endBearing(coords: readonly LngLat[]): number | undefined {
  const n = coords.length;
  return n < 2 ? undefined : bearingDeg(coords[n - 2] as LngLat, coords[n - 1] as LngLat);
}

function startBearing(coords: readonly LngLat[]): number | undefined {
  return coords.length < 2 ? undefined : bearingDeg(coords[0] as LngLat, coords[1] as LngLat);
}

function withBearings(before: number | undefined, after: number | undefined): object {
  return {
    ...(before === undefined ? {} : { bearingBeforeDeg: before }),
    ...(after === undefined ? {} : { bearingAfterDeg: after }),
  };
}

function emitLevelChange(
  segment: RouteSegment,
  next: RouteSegment,
  offsetM: number,
  venue: Venue,
  emitter: Emitter,
): void {
  const hop = segment.exitVia;
  if (hop === undefined) return;
  const position = segment.coordinates[segment.coordinates.length - 1] as LngLat;
  const fromOrdinal = venue.level(segment.levelId)?.ordinal ?? 0;
  const toOrdinal = venue.level(hop.toLevelId)?.ordinal ?? 0;
  emitter.push(
    (distanceBeforeM, off) => ({
      type: 'level-change',
      at: { position, levelId: segment.levelId },
      distanceBeforeM,
      offsetM: off,
      ...withBearings(endBearing(segment.coordinates), startBearing(next.coordinates)),
      connectorId: hop.connectorId,
      connectorType: hop.type,
      fromLevelId: segment.levelId,
      toLevelId: hop.toLevelId,
      direction: toOrdinal >= fromOrdinal ? 'up' : 'down',
    }),
    offsetM,
  );
}

/**
 * Turns a routed leg into depart, turn, level-change and arrive manoeuvres.
 * Set `options.continuation` for a leg that follows another (a later leg of a via route):
 * it then has no depart manoeuvre, since the walker is already underway.
 */
export function buildManeuvers(leg: RouteLeg, venue: Venue, options: ManeuverOptions = {}): Maneuver[] {
  const settings: Settings = {
    minTurnDeg: options.minTurnDeg ?? 20,
    minLegM: options.minLegM ?? 4,
    landmarkRadiusM: options.landmarkRadiusM ?? 20,
    excluded: excludedSpaces(leg, venue, options.excludeLandmarks ?? []),
  };
  const segments = leg.segments;
  const firstSegment = segments[0];
  const lastSegment = segments[segments.length - 1];
  if (firstSegment === undefined || lastSegment === undefined) return [];
  const emitter = makeEmitter();
  const start = firstSegment.coordinates[0] as LngLat;
  if (options.continuation !== true) {
    emitter.push(
      (distanceBeforeM, offsetM) => ({
        type: 'depart',
        at: { position: start, levelId: firstSegment.levelId },
        distanceBeforeM,
        offsetM,
        ...withBearings(undefined, startBearing(firstSegment.coordinates)),
      }),
      0,
    );
  }
  let baseM = 0;
  segments.forEach((segment, index) => {
    emitTurns(segment, baseM, venue, settings, emitter);
    baseM += lineLengthM(segment.coordinates);
    const next = segments[index + 1];
    if (next !== undefined) emitLevelChange(segment, next, baseM, venue, emitter);
  });
  const end = lastSegment.coordinates[lastSegment.coordinates.length - 1] as LngLat;
  emitter.push(
    (distanceBeforeM, offsetM) => ({
      type: 'arrive',
      at: { position: end, levelId: lastSegment.levelId },
      distanceBeforeM,
      offsetM,
      ...withBearings(endBearing(lastSegment.coordinates), undefined),
    }),
    baseM,
  );
  return emitter.out;
}
