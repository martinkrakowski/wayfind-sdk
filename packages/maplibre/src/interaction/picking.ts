import type { Space, Venue } from '@wayfind-sdk/core';
import type { MapLike } from '../types.js';

/** Extra reach, in CSS px, around a touch so a thumb can hit a small unit. */
export const TOUCH_TOLERANCE_PX = 10;

export interface PointerTraits {
  /** True when the primary pointer can hover and is precise. Hover colours are for these only. */
  readonly fine: boolean;
  readonly tolerancePx: number;
}

/** What the primary pointer is. Without `matchMedia` (a test double) it is a mouse. */
export function pointerTraits(): PointerTraits {
  const coarse = globalThis.matchMedia?.('(hover: none), (pointer: coarse)').matches === true;
  return { fine: !coarse, tolerancePx: coarse ? TOUCH_TOLERANCE_PX : 0 };
}

interface ScreenPoint { x: number; y: number }

function isScreenPoint(point: unknown): point is ScreenPoint {
  return typeof point === 'object' && point !== null && 'x' in point && 'y' in point;
}

function spacesIn(map: MapLike, venue: Venue, layers: readonly string[], area: unknown): Space[] {
  const spaces: Space[] = [];
  for (const feature of map.queryRenderedFeatures(area, { layers: [...layers] })) {
    const id = feature.properties?.id;
    const space = typeof id === 'string' ? venue.space(id) : undefined;
    if (space && !spaces.includes(space)) spaces.push(space);
  }
  return spaces;
}

/** The spaces under a pointer, top first. A tolerance adds a second query over a box, used only when the exact point hits nothing. */
export function pickSpaces(map: MapLike, venue: Venue, layers: readonly string[], point: unknown, tolerancePx = 0): Space[] {
  const exact = spacesIn(map, venue, layers, point);
  if (exact.length > 0 || tolerancePx <= 0 || !isScreenPoint(point)) return exact;
  const { x, y } = point;
  return spacesIn(map, venue, layers, [[x - tolerancePx, y - tolerancePx], [x + tolerancePx, y + tolerancePx]]);
}
