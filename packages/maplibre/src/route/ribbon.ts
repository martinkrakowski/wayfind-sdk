import type { Feature, Polygon } from 'geojson';
import type { LevelId, LngLat } from '@wayfind-sdk/core';
import { square, strip } from '../floors/local.js';
import type { Ring } from '../floors/local.js';
import { progressToLeg, sliceAlong } from './geometry.js';
import type { RoutePlan } from './geometry.js';

export interface RibbonProps {
  levelId: LevelId;
  /** 1 for the part already walked, 0 for the part still to go. */
  walked: 0 | 1;
  /** Metres above the ground of the level's floor. */
  base: number;
  top: number;
}

export interface RibbonOptions {
  widthM: number;
  /** Thickness of the ribbon in metres. */
  thicknessM: number;
  /** Metres from the ground to the floor of each level. */
  offsetOf(levelId: LevelId): number;
}

/**
 * Break a polyline into thin rectangles, one per edge, each `widthM` wide. Each rectangle reaches half a width past
 * both ends, so neighbouring ones overlap at a corner and leave no gap. Lines cannot be raised in MapLibre, so the
 * stacked view draws the route as these extruded polygons.
 */
export function ribbonStrips(coords: readonly LngLat[], widthM: number): Ring[] {
  const rings: Ring[] = [];
  for (let i = 1; i < coords.length; i++) {
    const a = coords[i - 1] as LngLat;
    const b = coords[i] as LngLat;
    if (a[0] !== b[0] || a[1] !== b[1]) rings.push(strip(a, b, widthM, widthM / 2));
  }
  return rings;
}

type RibbonFeature = Feature<Polygon, RibbonProps>;

function pieces(coords: readonly LngLat[], props: RibbonProps, widthM: number): RibbonFeature[] {
  return ribbonStrips(coords, widthM).map((ring) => ({ type: 'Feature', geometry: { type: 'Polygon', coordinates: [ring] }, properties: props }));
}

/** The coordinates of a segment split at `walkedM` metres: [walked part, remaining part]. */
function splitAt(coords: readonly LngLat[], lengthM: number, walkedM: number): [LngLat[], LngLat[]] {
  return [sliceAlong(coords, 0, walkedM), sliceAlong(coords, walkedM, lengthM)];
}

function walkedMetres(index: number, active: number, lengthM: number, fraction: number): number {
  if (index < active) return lengthM;
  return index === active ? fraction * lengthM : 0;
}

/** A vertical column at a connector, and a flat bridge on the upper level to where the next segment starts. */
function transition(from: { coordinates: readonly LngLat[]; levelId: LevelId }, to: { coordinates: readonly LngLat[]; levelId: LevelId }, walked: 0 | 1, options: RibbonOptions): RibbonFeature[] {
  const exit = from.coordinates.at(-1);
  const entry = to.coordinates[0];
  if (!exit || !entry) return [];
  const low = options.offsetOf(from.levelId);
  const high = options.offsetOf(to.levelId);
  const { widthM, thicknessM } = options;
  const bottom = Math.min(low, high);
  const top = Math.max(low, high) + thicknessM;
  const column: RibbonFeature = { type: 'Feature', geometry: { type: 'Polygon', coordinates: [square(exit, widthM)] }, properties: { levelId: from.levelId, walked, base: bottom, top } };
  const bridge = pieces([exit, entry], { levelId: to.levelId, walked, base: high, top: high + thicknessM }, widthM);
  return [column, ...bridge];
}

/**
 * The stacked-view route: every drawn segment as ribbon polygons at its level's height, split into walked and
 * remaining at `fraction` of the route, with a column and a bridge wherever the route changes level.
 */
export function routeRibbon(plan: RoutePlan, fraction: number, options: RibbonOptions): RibbonFeature[] {
  const here = progressToLeg(plan, fraction);
  const features: RibbonFeature[] = [];
  const { segments } = plan;
  for (const segment of segments) {
    const base = options.offsetOf(segment.levelId);
    const walkedM = walkedMetres(segment.index, here.segmentIndex, segment.lengthM, here.segmentFraction);
    const [done, left] = splitAt(segment.coordinates, segment.lengthM, walkedM);
    const props = { levelId: segment.levelId, base, top: base + options.thicknessM };
    features.push(...pieces(done, { ...props, walked: 1 }, options.widthM), ...pieces(left, { ...props, walked: 0 }, options.widthM));
    const next = segments[segment.index + 1];
    if (next && next.legIndex === segment.legIndex && next.levelId !== segment.levelId) {
      features.push(...transition(segment, next, segment.index < here.segmentIndex ? 1 : 0, options));
    }
  }
  return features;
}
