import type { Venue } from '@wayfind-sdk/core';
import { greenfieldCommons } from '@wayfind-sdk/fixtures';
import { parseVenue } from '@wayfind-sdk/core';
import type { CameraMapLike } from '../src/camera/types.js';
import type { VenueMapController } from '../src/types.js';

type Listener = (event: any) => void;

export interface CameraState { center: { lng: number; lat: number }; zoom: number; bearing: number; pitch: number }

/** A map double whose eases stay running until the test calls `finish()`. */
export class FakeCameraMap implements CameraMapLike {
  state: CameraState = { center: { lng: -39.9995, lat: 35.0004 }, zoom: 18, bearing: 0, pitch: 0 };
  readonly eases: Array<Record<string, unknown>> = [];
  readonly jumps: Array<Record<string, unknown>> = [];
  stops = 0;
  easing: Record<string, unknown> | undefined;
  readonly listeners = new Map<string, Set<Listener>>();
  readonly corner = { style: { top: '', right: '', bottom: '', left: '' } };
  readonly container = {
    clientWidth: 800,
    clientHeight: 600,
    querySelector: (selector: string) => (selector === '.maplibregl-ctrl-bottom-right' ? this.corner : null),
  };

  private apply(options: Record<string, unknown>): void {
    const [lng, lat] = options.center as [number, number];
    this.state = { center: { lng, lat }, zoom: options.zoom as number, bearing: options.bearing as number, pitch: options.pitch as number };
  }
  easeTo(options: Record<string, unknown>): void {
    this.eases.push(options);
    this.easing = options;
    this.fire('movestart', {});
  }
  jumpTo(options: Record<string, unknown>): void {
    this.jumps.push(options);
    this.apply(options);
    this.fire('moveend', {});
  }
  stop(): void {
    this.stops += 1;
    if (!this.easing) return;
    this.easing = undefined;
    this.fire('moveend', {});
  }
  /** Let the running ease reach its target. */
  finish(): void {
    const options = this.easing;
    if (!options) return;
    this.easing = undefined;
    this.apply(options);
    this.fire('moveend', {});
  }
  getCenter() {
    return this.state.center;
  }
  getZoom(): number {
    return this.state.zoom;
  }
  getBearing(): number {
    return this.state.bearing;
  }
  getPitch(): number {
    return this.state.pitch;
  }
  getMaxPitch(): number {
    return 70;
  }
  getContainer(): HTMLElement {
    return this.container as unknown as HTMLElement;
  }
  on(type: string, listener: Listener): void {
    const set = this.listeners.get(type) ?? new Set<Listener>();
    set.add(listener);
    this.listeners.set(type, set);
  }
  off(type: string, listener: Listener): void {
    this.listeners.get(type)?.delete(listener);
  }
  fire(type: string, event: unknown): void {
    for (const listener of Array.from(this.listeners.get(type) ?? [])) listener(event);
  }
  listenerCount(): number {
    return [...this.listeners.values()].reduce((n, set) => n + set.size, 0);
  }
}

export interface CameraRig { map: FakeCameraMap; controller: VenueMapController; venue: Venue; levels: string[]; announced: string[]; release(): void }

/** The greenfield venue behind a controller double whose `ready` the test can hold back. */
export function cameraRig(options: { hold?: boolean } = {}): CameraRig {
  const venue = parseVenue(greenfieldCommons);
  const map = new FakeCameraMap();
  const levels: string[] = [];
  let release = (): void => undefined;
  const ready = options.hold ? new Promise<void>((resolve) => (release = resolve)) : Promise.resolve();
  let level = 'level-l1';
  const announced: string[] = [];
  const controller = {
    map,
    venue,
    ready,
    announceStep: (index: number, count: number, text: string) => announced.push(`${index}/${count}: ${text}`),
    getLevel: () => level,
    setLevel: (id: string) => {
      level = id;
      levels.push(id);
    },
  } as unknown as VenueMapController;
  return { map, controller, venue, levels, announced, release: () => release() };
}
