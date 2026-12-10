import { CatmullRomCurve3, Color, Mesh, ShaderMaterial, TubeGeometry, Vector3 } from 'three';
import type { LevelId, LngLat } from '@wayfind-sdk/core';
import type { RoutePlan } from '../route/geometry.js';
import { toLocal } from './mercator.js';
import type { LocalFrame } from './mercator.js';

export interface RouteTubeOptions {
  /** Radius of the tube in metres. Default 0.35. */
  radiusM?: number;
  /** Height of the tube's centre above its floor in metres. Default 0.4. */
  liftM?: number;
  radialSegments?: number;
  /** Colours as CSS hex strings. */
  walked: string;
  remaining: string;
}

const MIN_STEP_M = 0.01;
const SEGMENTS_PER_POINT = 3;
const MAX_SEGMENTS = 2000;

const VERTEX = `
varying float vAlong;
void main() {
  vAlong = uv.x;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const FRAGMENT = `
uniform float uProgress;
uniform vec3 uWalked;
uniform vec3 uRemaining;
varying float vAlong;
void main() {
  gl_FragColor = vec4(vAlong < uProgress ? uWalked : uRemaining, 1.0);
  #include <colorspace_fragment>
}`;

/** The centre line of a route in local metres: every segment at the altitude of its level, repeated points dropped. */
export function routePath(plan: RoutePlan, frame: LocalFrame, altitudeOf: (levelId: LevelId) => number, liftM: number): Vector3[] {
  const points: Vector3[] = [];
  for (const segment of plan.segments) {
    const altitude = altitudeOf(segment.levelId) + liftM;
    for (const position of segment.coordinates as readonly LngLat[]) {
      const [x, y, z] = toLocal(frame, position, altitude);
      const next = new Vector3(x, y, z);
      const last = points.at(-1);
      if (!last || last.distanceTo(next) > MIN_STEP_M) points.push(next);
    }
  }
  return points;
}

/** The route as a rounded tube with a walked and a remaining colour split at a progress fraction of its length. */
export class RouteTube {
  readonly mesh: Mesh<TubeGeometry, ShaderMaterial>;

  constructor(path: readonly Vector3[], options: RouteTubeOptions) {
    const curve = new CatmullRomCurve3([...path], false, 'centripetal');
    const segments = Math.min(MAX_SEGMENTS, Math.max(2, path.length * SEGMENTS_PER_POINT));
    const geometry = new TubeGeometry(curve, segments, options.radiusM ?? 0.35, options.radialSegments ?? 12, false);
    const material = new ShaderMaterial({
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      uniforms: { uProgress: { value: 0 }, uWalked: { value: new Color(options.walked) }, uRemaining: { value: new Color(options.remaining) } },
    });
    this.mesh = new Mesh(geometry, material);
  }

  /** Walked part as a fraction of the tube's length, 0..1. One uniform write; no geometry is rebuilt. */
  setProgress(fraction: number): void {
    const value = Number.isNaN(fraction) ? 0 : Math.min(1, Math.max(0, fraction));
    this.mesh.material.uniforms['uProgress'] = { value };
  }

  get progress(): number {
    return this.mesh.material.uniforms['uProgress']?.value as number;
  }

  setColours(walked: string, remaining: string): void {
    const { uniforms } = this.mesh.material;
    uniforms['uWalked'] = { value: new Color(walked) };
    uniforms['uRemaining'] = { value: new Color(remaining) };
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
