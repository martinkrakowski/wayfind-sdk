import type { LngLat } from '@wayfind-sdk/core';

const EARTH_CIRCUMFERENCE_M = 40075016.686;
const DEG = Math.PI / 180;

/** A local frame: metres east, north and up of one origin, mapped onto MapLibre's mercator units. */
export interface LocalFrame {
  readonly origin: LngLat;
  /** Mercator x and y of the origin, 0..1. */
  readonly x: number;
  readonly y: number;
  /** Mercator units in one metre at the origin's latitude. */
  readonly scale: number;
}

/** Spherical mercator of a position, with x and y in 0..1 across the world (y grows southward). */
export function mercatorOf(position: LngLat): { x: number; y: number } {
  const x = (position[0] + 180) / 360;
  const y = 0.5 - Math.log(Math.tan(Math.PI / 4 + (position[1] * DEG) / 2)) / (2 * Math.PI);
  return { x, y };
}

export function localFrame(origin: LngLat): LocalFrame {
  const { x, y } = mercatorOf(origin);
  return { origin, x, y, scale: 1 / (EARTH_CIRCUMFERENCE_M * Math.cos(origin[1] * DEG)) };
}

/** Metres east, north and up of the frame origin, for a position and an altitude above the ground. */
export function toLocal(frame: LocalFrame, position: LngLat, altitudeM = 0): [east: number, north: number, up: number] {
  const { x, y } = mercatorOf(position);
  return [(x - frame.x) / frame.scale, -(y - frame.y) / frame.scale, altitudeM];
}

/**
 * The column-major matrix that takes local metres (x east, y north, z up) to mercator units. Multiplying the map's
 * projection matrix by it gives the clip-space position, so a three.js camera needs no other transform.
 */
export function modelMatrix(frame: LocalFrame): number[] {
  const s = frame.scale;
  return [s, 0, 0, 0, 0, -s, 0, 0, 0, 0, s, 0, frame.x, frame.y, 0, 1];
}

/** The map's own projection matrix from the arguments of a custom layer's `render`, across MapLibre versions. */
export function projectionMatrixOf(args: unknown): ArrayLike<number> | undefined {
  if (Array.isArray(args) || ArrayBuffer.isView(args)) return args as ArrayLike<number>;
  const record = (args ?? {}) as { defaultProjectionData?: { mainMatrix?: ArrayLike<number> }; modelViewProjectionMatrix?: ArrayLike<number> };
  return record.defaultProjectionData?.mainMatrix ?? record.modelViewProjectionMatrix;
}
