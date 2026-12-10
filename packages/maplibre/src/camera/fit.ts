import type { LngLat } from '@wayfind-sdk/core';

export interface Padding { top: number; right: number; bottom: number; left: number }
export interface Viewport { width: number; height: number }

export interface FitOptions {
  viewport: Viewport;
  padding?: Padding;
  bearing?: number;
  pitch?: number;
  maxZoom?: number;
  minZoom?: number;
  /** Clear space kept inside the padded rectangle. Default 16. */
  marginPx?: number;
}
export interface FitResult { center: LngLat; zoom: number }

const TILE_SIZE = 512;
/** MapLibre's vertical field of view is fixed at 0.6435 rad, which puts the camera 1.5 viewport heights from the centre. */
const CAMERA_DISTANCE_PER_HEIGHT = 1.5;
const BISECT_STEPS = 24;
const CORRECTION_PASSES = 2;
const RAD = Math.PI / 180;

export const NO_PADDING: Padding = { top: 0, right: 0, bottom: 0, left: 0 };

type Pair = readonly [number, number];

function toWorld([lng, lat]: LngLat): Pair {
  const sin = Math.sin(lat * RAD);
  return [lng / 360 + 0.5, 0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)];
}

function fromWorld([x, y]: Pair): LngLat {
  return [(x - 0.5) * 360, (Math.atan(Math.exp((0.5 - y) * 2 * Math.PI)) * 2 - Math.PI / 2) / RAD];
}

/** World offset (east, north) to the screen-aligned frame of a map turned to `bearing`: x right, y up. */
function rotate([east, north]: Pair, bearing: number): Pair {
  const c = Math.cos(bearing * RAD);
  const s = Math.sin(bearing * RAD);
  return [east * c - north * s, east * s + north * c];
}

function unrotate([x, y]: Pair, bearing: number): Pair {
  return rotate([x, y], -bearing);
}

/**
 * Where a ground point lands on screen, in CSS px from the centre of the padded rectangle (x right, y up).
 * `offset` is in rotated world units from the map centre. Undefined at or past the horizon.
 */
export function projectGround(offset: Pair, zoom: number, pitch: number, viewportHeight: number): Pair | undefined {
  const scale = TILE_SIZE * 2 ** zoom;
  const distance = CAMERA_DISTANCE_PER_HEIGHT * viewportHeight;
  const theta = pitch * RAD;
  const x = offset[0] * scale;
  const y = offset[1] * scale;
  const depth = distance + y * Math.sin(theta);
  if (depth <= 0) return undefined;
  const k = distance / depth;
  return [x * k, y * Math.cos(theta) * k];
}

interface Frame { offsets: Pair[]; pitch: number; halfWidth: number; halfHeight: number; height: number }

function allInside(frame: Frame, zoom: number): boolean {
  return frame.offsets.every((offset) => {
    const p = projectGround(offset, zoom, frame.pitch, frame.height);
    return p !== undefined && Math.abs(p[0]) <= frame.halfWidth && Math.abs(p[1]) <= frame.halfHeight;
  });
}

function largestZoom(frame: Frame, minZoom: number, maxZoom: number): number {
  if (allInside(frame, maxZoom)) return maxZoom;
  let lo = minZoom;
  let hi = maxZoom;
  for (let i = 0; i < BISECT_STEPS; i++) {
    const mid = (lo + hi) / 2;
    if (allInside(frame, mid)) lo = mid;
    else hi = mid;
  }
  return lo;
}

function midpoint(values: readonly Pair[]): Pair {
  const xs = values.map((v) => v[0]);
  const ys = values.map((v) => v[1]);
  return [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2];
}

/** How far the group's screen midpoint sits from the middle of the padded rectangle, as a shift of the map centre in rotated world units. */
function recentreShift(frame: Frame, zoom: number): Pair {
  const projected = frame.offsets.map((o) => projectGround(o, zoom, frame.pitch, frame.height)).filter((p): p is Pair => p !== undefined);
  if (projected.length === 0) return [0, 0];
  const [mx, my] = midpoint(projected);
  const mid = midpoint(frame.offsets);
  const theta = frame.pitch * RAD;
  const k = 1 / (1 + (mid[1] * TILE_SIZE * 2 ** zoom * Math.sin(theta)) / (CAMERA_DISTANCE_PER_HEIGHT * frame.height));
  const scale = TILE_SIZE * 2 ** zoom;
  return [mx / k / scale, my / (k * Math.cos(theta)) / scale];
}

/**
 * The camera that holds every point inside the padded rectangle with `marginPx` to spare, at any pitch.
 * Fits in the bearing-rotated frame, scales for perspective, then verifies by projecting the points and
 * recentres the group once. The returned zoom is always one at which every point projects inside.
 */
export function fitPoints(points: readonly LngLat[], options: FitOptions): FitResult {
  if (points.length === 0) throw new RangeError('fitPoints needs at least one point');
  const { viewport, bearing = 0, pitch = 0, maxZoom = 22, minZoom = 0, marginPx = 16 } = options;
  const pad = options.padding ?? NO_PADDING;
  const rotated = points.map((p) => {
    const [x, y] = toWorld(p);
    return rotate([x, -y], bearing);
  });
  const frame: Frame = {
    offsets: [],
    pitch,
    halfWidth: Math.max(1, (viewport.width - pad.left - pad.right) / 2 - marginPx),
    halfHeight: Math.max(1, (viewport.height - pad.top - pad.bottom) / 2 - marginPx),
    height: viewport.height,
  };
  let centre = midpoint(rotated);
  let zoom = minZoom;
  for (let pass = 0; pass <= CORRECTION_PASSES; pass++) {
    const [cx, cy] = centre;
    frame.offsets = rotated.map((p): Pair => [p[0] - cx, p[1] - cy]);
    zoom = largestZoom(frame, minZoom, maxZoom);
    if (pass === CORRECTION_PASSES) break;
    const [dx, dy] = recentreShift(frame, zoom);
    centre = [cx + dx, cy + dy];
  }
  const [east, north] = unrotate(centre, bearing);
  return { center: fromWorld([east, -north]), zoom };
}
