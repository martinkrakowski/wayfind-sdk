import { distanceM } from '@wayfind-sdk/core';
import type { LngLat, Route, RouteSegment } from '@wayfind-sdk/core';

export type RouteLineState = 'remaining' | 'walked';

function lerp(a: LngLat, b: LngLat, t: number): LngLat {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
}

/**
 * Split a line `offsetM` metres from its start. The split point belongs to both halves.
 * An offset of 0 or less gives an empty `before`; an offset at or beyond the end gives an empty `after`.
 */
export function splitLineAt(coords: readonly LngLat[], offsetM: number): { before: LngLat[]; after: LngLat[] } {
  if (coords.length === 0) return { before: [], after: [] };
  if (!(offsetM > 0)) return { before: [], after: [...coords] };
  const before: LngLat[] = [coords[0] as LngLat];
  let remaining = offsetM;
  for (let i = 1; i < coords.length; i++) {
    const a = coords[i - 1] as LngLat;
    const b = coords[i] as LngLat;
    const len = distanceM(a, b);
    if (remaining < len) {
      const point = lerp(a, b, remaining / len);
      before.push(point);
      return { before, after: [point, ...coords.slice(i)] };
    }
    before.push(b);
    remaining -= len;
    if (remaining === 0) return { before, after: coords.slice(i) };
  }
  return { before, after: [] };
}

type Feature = GeoJSON.Feature<GeoJSON.LineString | GeoJSON.Point>;

function lineFeature(coords: readonly LngLat[], levelId: string, legIndex: number, state: RouteLineState): Feature[] {
  if (coords.length < 2) return [];
  return [
    {
      type: 'Feature',
      geometry: { type: 'LineString', coordinates: coords.map((c) => [c[0], c[1]]) },
      properties: { levelId, legIndex, state },
    },
  ];
}

function segmentLines(segment: RouteSegment, legIndex: number, startM: number, progressM: number): Feature[] {
  const coords = segment.coordinates;
  const local = progressM - startM;
  if (local <= 0) return lineFeature(coords, segment.levelId, legIndex, 'remaining');
  if (local >= segment.distanceM) return lineFeature(coords, segment.levelId, legIndex, 'walked');
  const { before, after } = splitLineAt(coords, local);
  return [
    ...lineFeature(before, segment.levelId, legIndex, 'walked'),
    ...lineFeature(after, segment.levelId, legIndex, 'remaining'),
  ];
}

function pointFeature(position: LngLat, props: Record<string, unknown>): Feature {
  return { type: 'Feature', geometry: { type: 'Point', coordinates: [position[0], position[1]] }, properties: props };
}

function transferPoint(segment: RouteSegment, legIndex: number): Feature[] {
  const exit = segment.coordinates[segment.coordinates.length - 1];
  if (!segment.exitVia || !exit) return [];
  return [
    pointFeature(exit, {
      role: 'transfer',
      levelId: segment.levelId,
      legIndex,
      toLevelId: segment.exitVia.toLevelId,
    }),
  ];
}

function destinationPoint(route: Route): Feature[] {
  const legIndex = route.legs.length - 1;
  const leg = route.legs[legIndex];
  if (!leg) return [];
  const last = leg.segments[leg.segments.length - 1];
  const end = last?.coordinates[last.coordinates.length - 1] ?? leg.destination.point.position;
  const levelId = last?.levelId ?? leg.destination.point.levelId;
  return [pointFeature(end, { role: 'destination', levelId, legIndex })];
}

function clampProgress(progressM: number | null, totalM: number): number {
  if (progressM === null || Number.isNaN(progressM)) return 0;
  return Math.min(Math.max(progressM, 0), totalM);
}

/**
 * Build the overlay's GeoJSON. `progressM` is metres walked from the route start across all legs;
 * null means nothing is walked. The segment holding the offset is split in two.
 */
export function routeToFeatureCollection(route: Route, progressM: number | null): GeoJSON.FeatureCollection {
  const progress = clampProgress(progressM, route.distanceM);
  const features: Feature[] = [];
  let startM = 0;
  route.legs.forEach((leg, legIndex) => {
    for (const segment of leg.segments) {
      features.push(...segmentLines(segment, legIndex, startM, progress), ...transferPoint(segment, legIndex));
      startM += segment.distanceM;
    }
  });
  features.push(...destinationPoint(route));
  return { type: 'FeatureCollection', features };
}
