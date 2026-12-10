import { BufferAttribute, BufferGeometry, Mesh, MeshLambertMaterial } from 'three';
import type { Venue } from '@wayfind-sdk/core';
import { runBetween, stopsOf } from '../connectors/geometry.js';
import type { LocalFrame } from './mercator.js';
import { toLocal } from './mercator.js';

export interface Ramp {
  /** Local metres of the low end's centre line, at the top surface. */
  readonly from: readonly [number, number, number];
  readonly to: readonly [number, number, number];
  readonly widthM: number;
  readonly thicknessM: number;
}

type V3 = readonly [number, number, number];

/** A sloped slab: one flat quad per face, so each face is shaded flat. 36 vertices. */
export function rampGeometry(ramp: Ramp): BufferGeometry {
  const dx = ramp.to[0] - ramp.from[0];
  const dy = ramp.to[1] - ramp.from[1];
  const length = Math.hypot(dx, dy) || 1;
  const px = (-dy / length) * (ramp.widthM / 2);
  const py = (dx / length) * (ramp.widthM / 2);
  const corner = (end: V3, side: 1 | -1, drop: number): V3 => [end[0] + side * px, end[1] + side * py, end[2] - drop];
  const t = ramp.thicknessM;
  const [a0, a1, b0, b1] = [corner(ramp.from, 1, 0), corner(ramp.from, -1, 0), corner(ramp.to, 1, 0), corner(ramp.to, -1, 0)];
  const [c0, c1, d0, d1] = [corner(ramp.from, 1, t), corner(ramp.from, -1, t), corner(ramp.to, 1, t), corner(ramp.to, -1, t)];
  // Faces as counter-clockwise quads seen from outside: top, bottom, two sides, two ends.
  const quads: V3[][] = [
    [a0, b0, b1, a1],
    [c1, d1, d0, c0],
    [a0, c0, d0, b0],
    [a1, b1, d1, c1],
    [a0, a1, c1, c0],
    [b0, d0, d1, b1],
  ];
  const positions: number[] = [];
  for (const [p, q, r, s] of quads as [V3, V3, V3, V3][]) positions.push(...p, ...q, ...r, ...p, ...r, ...s);
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  geometry.computeVertexNormals();
  return geometry;
}


export interface EscalatorOptions {
  readonly venue: Venue;
  readonly frame: LocalFrame;
  /** Metres from the ground to the floor of a level (0 in single mode). */
  readonly offsetOf: (levelId: string) => number;
  readonly stacked: boolean;
  readonly widthM: number;
  readonly thicknessM: number;
  /** Rise of a run in single mode, where levels share one floor height. */
  readonly riseM: number;
  readonly colour: string;
}

/** One ramp per escalator run: from each stop towards the next one up, rising to that level's floor when stacked. */
export function escalatorRamps(options: EscalatorOptions): Ramp[] {
  const { venue, frame } = options;
  const ramps: Ramp[] = [];
  for (const connector of venue.connectors) {
    if (connector.type !== 'escalator') continue;
    const stops = stopsOf(venue, connector);
    stops.forEach((stop, index) => {
      const upper = stops[index + 1];
      const other = upper ?? stops[index - 1];
      const { dir, lengthM } = runBetween(stop.node.position, other?.node.position);
      const floor = options.offsetOf(stop.node.levelId);
      const rise = options.stacked && upper ? options.offsetOf(upper.node.levelId) - floor : options.riseM;
      const [x, y] = toLocal(frame, stop.node.position, 0);
      ramps.push({
        from: [x, y, floor + options.thicknessM],
        to: [x + dir[0] * lengthM, y + dir[1] * lengthM, floor + options.thicknessM + rise],
        widthM: options.widthM,
        thicknessM: options.thicknessM,
      });
    });
  }
  return ramps;
}

export function escalatorMesh(ramp: Ramp, colour: string): Mesh<BufferGeometry, MeshLambertMaterial> {
  return new Mesh(rampGeometry(ramp), new MeshLambertMaterial({ color: colour }));
}
