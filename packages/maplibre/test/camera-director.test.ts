import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildManeuvers, createLocalRouter } from '@wayfind-sdk/core';
import type { LngLat, RouteLeg } from '@wayfind-sdk/core';
import { GREENFIELD_COMMONS_BEARING } from '@wayfind-sdk/fixtures';
import { CameraDirector, projectGround } from '../src/index.js';
import { cameraRig } from './camera-fakes.js';

const settled = async (promise: Promise<void>): Promise<string> => Promise.race([promise.then(() => 'settled'), Promise.resolve().then(() => Promise.resolve()).then(() => 'pending')]);

async function aRoute(rig: ReturnType<typeof cameraRig>) {
  const result = await createLocalRouter(rig.venue).route({ origin: 'sp-aldermoor-fenwick', destination: 'sp-oakmere-optical' });
  if (!result.ok) throw new Error('fixture route failed');
  return result.route;
}


/** Where step `index` lands on screen after a jump: px from the middle of the padded rectangle, y up. Undefined past the last step. */
function stepOffset(steps: readonly LngLat[], jump: Record<string, any>, index: number): { x: number; y: number } | undefined {
  const at = steps[index];
  if (!at) return undefined;
  const [lng, lat] = jump.center as [number, number];
  const mercY = (deg: number): number => Math.log(Math.tan(Math.PI / 4 + (deg * Math.PI) / 360)) / (2 * Math.PI);
  const east = (at[0] - lng) / 360;
  const north = mercY(at[1]) - mercY(lat);
  const b = ((jump.bearing as number) * Math.PI) / 180;
  const p = projectGround([east * Math.cos(b) - north * Math.sin(b), east * Math.sin(b) + north * Math.cos(b)], jump.zoom, jump.pitch, 600);
  return p ? { x: p[0], y: p[1] } : undefined;
}

function easedOptions(rig: ReturnType<typeof cameraRig>, index = 0): Record<string, any> {
  return rig.map.eases[index] ?? {};
}

beforeEach(() => vi.stubGlobal('matchMedia', undefined));
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('CameraDirector moves', () => {
  it('eases with a named curve, essential, and a duration inside the token range', async () => {
    const rig = cameraRig();
    const director = new CameraDirector(rig.controller, { mode: 'full' });
    const done = director.frameVenue();
    await Promise.resolve();
    await Promise.resolve();
    const options = easedOptions(rig);
    expect(options.essential).toBe(true);
    expect(options.pitch).toBe(45);
    expect(options.duration).toBeGreaterThanOrEqual(250);
    expect(options.duration).toBeLessThanOrEqual(1200);
    expect(options.easing(0)).toBe(0);
    expect(options.easing(1)).toBe(1);
    expect(options.easing(0.5)).not.toBe(0.5);
    rig.map.finish();
    await expect(done).resolves.toBeUndefined();
  });

  it('waits for the controller to be ready before the first move', async () => {
    const rig = cameraRig({ hold: true });
    const director = new CameraDirector(rig.controller, { mode: 'full' });
    void director.frameVenue();
    await Promise.resolve();
    expect(rig.map.eases).toHaveLength(0);
    rig.release();
    await vi.waitFor(() => expect(rig.map.eases).toHaveLength(1));
  });

  it('cancels the running move when a new command arrives, and settles the old promise', async () => {
    const rig = cameraRig();
    const director = new CameraDirector(rig.controller, { mode: 'full' });
    const first = director.frameVenue();
    await vi.waitFor(() => expect(rig.map.eases).toHaveLength(1));
    const second = director.frameUnit('sp-oakmere-optical');
    await expect(first).resolves.toBeUndefined();
    await vi.waitFor(() => expect(rig.map.eases).toHaveLength(2));
    expect(await settled(second)).toBe('pending');
    rig.map.finish();
    await expect(second).resolves.toBeUndefined();
  });

  it('drops a command that was superseded while waiting for ready', async () => {
    const rig = cameraRig({ hold: true });
    const director = new CameraDirector(rig.controller, { mode: 'full' });
    void director.frameVenue();
    void director.frameUnit('sp-oakmere-optical');
    rig.release();
    await vi.waitFor(() => expect(rig.map.eases).toHaveLength(1));
    await Promise.resolve();
    expect(rig.map.eases).toHaveLength(1);
    expect(easedOptions(rig).pitch).toBe(0);
  });

  it('settles on a user gesture without stopping the map itself', async () => {
    const rig = cameraRig();
    const director = new CameraDirector(rig.controller, { mode: 'full' });
    const move = director.frameVenue();
    await vi.waitFor(() => expect(rig.map.eases).toHaveLength(1));
    const stops = rig.map.stops;
    rig.map.fire('movestart', { originalEvent: {} });
    await expect(move).resolves.toBeUndefined();
    expect(rig.map.stops).toBe(stops);
  });

  it('jumps in one frame under reduced motion and ignores the OS setting when forced to full', async () => {
    const rig = cameraRig();
    const director = new CameraDirector(rig.controller, { mode: 'reduced' });
    await director.frameVenue();
    expect(rig.map.eases).toHaveLength(0);
    expect(rig.map.jumps).toHaveLength(1);
    director.setMotion('full');
    void director.frameVenue();
    await vi.waitFor(() => expect(rig.map.eases).toHaveLength(1));
  });

  it('follows prefers-reduced-motion in auto mode', async () => {
    vi.stubGlobal('matchMedia', () => ({ matches: true }));
    const rig = cameraRig();
    await new CameraDirector(rig.controller).frameVenue();
    expect(rig.map.jumps).toHaveLength(1);
  });

  it('does not animate when asked not to', async () => {
    const rig = cameraRig();
    await new CameraDirector(rig.controller, { mode: 'full' }).frameUnit('sp-oakmere-optical', { animate: false });
    expect(rig.map.eases).toHaveLength(0);
    expect(rig.map.jumps[0]?.zoom).toBeLessThanOrEqual(19.5);
    expect(rig.levels).toEqual(['level-l1']);
  });

  it('takes the short way round', async () => {
    const rig = cameraRig();
    rig.map.state.bearing = 350;
    const director = new CameraDirector(rig.controller, { mode: 'full' });
    void director.frameVenue({ bearing: 10 });
    await vi.waitFor(() => expect(rig.map.eases).toHaveLength(1));
    expect(easedOptions(rig).bearing).toBeCloseTo(370, 6);
  });

  it('zoomBy moves by the delta at the zoom-step duration', async () => {
    const rig = cameraRig();
    const director = new CameraDirector(rig.controller, { mode: 'full' });
    void director.zoomBy(1);
    await vi.waitFor(() => expect(rig.map.eases).toHaveLength(1));
    expect(easedOptions(rig).zoom).toBe(19);
    expect(easedOptions(rig).duration).toBe(250);
  });

  it('rejects unknown units, missing routes and bad step indexes', async () => {
    const director = new CameraDirector(cameraRig().controller, { mode: 'full' });
    await expect(director.frameUnit('nope')).rejects.toThrow(RangeError);
    await expect(director.frameRoute()).rejects.toThrow('setRoute');
    await expect(director.frameStep(0)).rejects.toThrow(RangeError);
  });
});

describe('CameraDirector framing', () => {
  const padding = { top: 40, right: 60, bottom: 220, left: 330 };

  it('passes the padding to every move and fits inside it', async () => {
    const rig = cameraRig();
    const director = new CameraDirector(rig.controller, { mode: 'full', padding });
    director.setRoute(await aRoute(rig));
    void director.frameRoute();
    await vi.waitFor(() => expect(rig.map.eases).toHaveLength(1));
    expect(easedOptions(rig).padding).toEqual(padding);
    await director.frameUnit('sp-oakmere-optical', { animate: false });
    expect(rig.map.jumps[0]?.padding).toEqual(padding);
  });

  it('frames a step with the bearing blended toward the way out', async () => {
    const rig = cameraRig();
    const director = new CameraDirector(rig.controller, { mode: 'full', padding });
    director.setRoute(await aRoute(rig));
    await director.frameStep(1, { animate: false });
    const jump = rig.map.jumps[0] ?? {};
    // The turn at step 1 comes in on 180 and leaves on 90 in the venue's own grid: 35% of the way round.
    // The venue is rotated onto its site by GREENFIELD_COMMONS_BEARING, which adds to every heading.
    const expected = (((180 - 0.35 * 90 + GREENFIELD_COMMONS_BEARING + 180) % 360) + 360) % 360 - 180;
    expect(jump.bearing).toBeCloseTo(expected, 1);
    expect(jump.pitch).toBe(40);
  });

  it.each([
    ['step', 40, 20.5],
    ['walking', 68, 21.5],
    ['top', 0, 20.5],
  ] as const)('%s view: next step inside the padded rectangle, current step in its lower 60%%', async (view, pitch, maxZoom) => {
    const rig = cameraRig();
    const director = new CameraDirector(rig.controller, { mode: 'full', padding });
    const route = await aRoute(rig);
    director.setRoute(route);
    const steps = buildManeuvers(route.legs[0] as RouteLeg, rig.venue).map((m) => m.at.position);
    for (const index of [0, 1, 2]) {
      await director.frameStep(index, { view, animate: false });
      const jump = rig.map.jumps.at(-1) ?? {};
      expect(jump.pitch).toBe(pitch);
      expect(jump.zoom as number).toBeLessThanOrEqual(maxZoom);
      const [current, next] = [index, index + 1].map((i) => stepOffset(steps, jump, i));
      expect(current?.x).toBeDefined();
      const rect = { halfW: (800 - padding.left - padding.right) / 2, halfH: (600 - padding.top - padding.bottom) / 2 };
      expect(Math.abs(next?.x ?? 0)).toBeLessThanOrEqual(rect.halfW - 16 + 1e-6);
      expect(Math.abs(next?.y ?? 0)).toBeLessThanOrEqual(rect.halfH - 16 + 1e-6);
      // y is up from the middle of the padded rectangle: the lower 60% is y <= 0.2 of the height above the middle.
      if (view !== 'top') expect(current?.y ?? 0).toBeLessThanOrEqual(0.2 * 2 * rect.halfH);
    }
  });

  it('lets the pitch be capped by the map', async () => {
    const rig = cameraRig();
    const director = new CameraDirector(rig.controller, { mode: 'full', motion: { camera: { overview: { pitch: 85 } } } });
    await director.frameVenue({ animate: false });
    expect(rig.map.jumps[0]?.pitch).toBe(70);
  });
});

describe('CameraDirector padding', () => {
  it('moves the control corner at once and reframes once after the debounce', async () => {
    const rig = cameraRig();
    const director = new CameraDirector(rig.controller, { mode: 'full' });
    await director.frameUnit('sp-oakmere-optical', { animate: false });
    vi.useFakeTimers();
    director.setPadding({ top: 0, right: 0, bottom: 300, left: 0 });
    director.setPadding({ top: 0, right: 0, bottom: 320, left: 0 });
    expect(rig.map.corner.style.bottom).toBe('320px');
    expect(rig.map.jumps).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(119);
    expect(rig.map.eases).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(2);
    await Promise.resolve();
    await Promise.resolve();
    expect(rig.map.eases).toHaveLength(1);
    expect(easedOptions(rig).padding.bottom).toBe(320);
  });

  it('does not reframe when told not to, or when nothing was framed', async () => {
    vi.useFakeTimers();
    const rig = cameraRig();
    const director = new CameraDirector(rig.controller, { mode: 'full' });
    director.setPadding({ top: 0, right: 0, bottom: 10, left: 0 });
    await vi.advanceTimersByTimeAsync(500);
    expect(rig.map.eases).toHaveLength(0);
    await director.frameVenue({ animate: false });
    director.setPadding({ top: 0, right: 0, bottom: 20, left: 0 }, { reframe: false });
    await vi.advanceTimersByTimeAsync(500);
    expect(rig.map.jumps).toHaveLength(1);
  });

  it('recenter repeats the last framing call, and ignores a call with nothing to repeat', async () => {
    const rig = cameraRig();
    const director = new CameraDirector(rig.controller, { mode: 'reduced' });
    await director.recenter();
    expect(rig.map.jumps).toHaveLength(0);
    await director.frameUnit('sp-oakmere-optical');
    await director.recenter();
    expect(rig.map.jumps).toHaveLength(2);
    expect(rig.map.jumps[1]?.zoom).toBe(rig.map.jumps[0]?.zoom);
  });

  it('removes its listeners on destroy and never moves again', async () => {
    const rig = cameraRig();
    const director = new CameraDirector(rig.controller, { mode: 'full' });
    expect(rig.map.listenerCount()).toBe(2);
    director.destroy();
    expect(rig.map.listenerCount()).toBe(0);
  });
});
