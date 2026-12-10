import { afterEach, describe, expect, it, vi } from 'vitest';
import { fitFeatures, fitRoute, focusManeuver, routeBounds } from '../src/camera.js';
import { maneuver, RouteFakeController, STEP, twoLevelRoute } from './route-fakes.js';

function argOf(c: RouteFakeController, call: number, arg: number): Record<string, number> {
  return (c.map.calls[call]?.args[arg] ?? {}) as Record<string, number>;
}

afterEach(() => vi.unstubAllGlobals());

describe('camera', () => {
  it('routeBounds per level and whole route', () => {
    const route = twoLevelRoute();
    expect(routeBounds(route, 'L0')).toEqual([[0, 0], [0, 2 * STEP]]);
    expect(routeBounds(route, 'L1')).toEqual([[0, 2 * STEP], [STEP, 2 * STEP]]);
    expect(routeBounds(route)).toEqual([[0, 0], [STEP, 2 * STEP]]);
    expect(routeBounds(route, 'L9')).toBeUndefined();
  });

  it('fitRoute passes padding, bearing and maxZoom to fitBounds', () => {
    const c = new RouteFakeController();
    fitRoute(c.asController(), twoLevelRoute(), { padding: 30, bearingDeg: 45, pitchDeg: 10 });
    expect(c.map.calls[0]).toEqual({
      method: 'fitBounds',
      args: [[[0, 0], [0, 2 * STEP]], { padding: 30, bearing: 45, pitch: 10, maxZoom: 20, duration: 600 }],
    });
  });

  it('fitRoute falls back to the whole route', () => {
    const c = new RouteFakeController({}, 'L7');
    fitRoute(c.asController(), twoLevelRoute());
    expect(c.map.calls[0]?.args[0]).toEqual([[0, 0], [STEP, 2 * STEP]]);
  });

  it('fitFeatures uses current-level points and polygons and ignores unknown IDs', () => {
    const venue = {
      space: (id: string) =>
        id === 's1'
          ? { levelId: 'L0', geometry: { type: 'Polygon', coordinates: [[[0, 0], [1, 0], [1, 1], [0, 0]]] } }
          : undefined,
      pointOf: (id: string) =>
        id === 'p1' ? { levelId: 'L0', position: [2, 3] } : id === 'p2' ? { levelId: 'L1', position: [9, 9] } : undefined,
    };
    const c = new RouteFakeController(venue);
    fitFeatures(c.asController(), ['s1', 'p1', 'p2', 'nope']);
    expect(c.map.calls[0]?.args[0]).toEqual([[0, 0], [2, 3]]);
    fitFeatures(c.asController(), ['nope', 'p2']);
    expect(c.map.calls).toHaveLength(1);
  });

  it('focusManeuver switches level and uses bearingBeforeDeg', () => {
    const c = new RouteFakeController({}, 'L0');
    const list = [
      maneuver({ levelId: 'L0', position: [0, 0] }, { after: 5 }),
      maneuver({ levelId: 'L1', position: [1, 1] }, { before: 90, after: 120 }),
      maneuver({ levelId: 'L1', position: [2, 2] }),
      maneuver({ levelId: 'L2', position: [3, 3] }),
    ];
    focusManeuver(c.asController(), list, 1);
    expect(c.levelId).toBe('L1');
    expect(c.map.calls[0]?.args).toEqual([[[1, 1], [2, 2]], { maxZoom: 20.5, duration: 600, bearing: 90 }]);
    focusManeuver(c.asController(), list, 0, { durationMs: 100 });
    expect(argOf(c, 1, 1).bearing).toBe(5);
    focusManeuver(c.asController(), list, 2);
    expect(argOf(c, 2, 1).bearing).toBe(0);
  });

  it('walking mode clamps pitch to getMaxPitch', () => {
    const c = new RouteFakeController();
    c.map.maxPitch = 45;
    const list = [maneuver({ levelId: 'L0', position: [4, 5] }, { before: 10 })];
    focusManeuver(c.asController(), list, 0, { mode: 'walking' });
    expect(c.map.calls[0]).toEqual({
      method: 'easeTo',
      args: [{ center: [4, 5], zoom: 21.5, bearing: 10, pitch: 45, duration: 600 }],
    });
    c.map.maxPitch = 85;
    focusManeuver(c.asController(), list, 0, { mode: 'walking', pitchDeg: 30 });
    expect(argOf(c, 1, 0).pitch).toBe(30);
  });

  it('reducedMotion forces duration 0', () => {
    const c = new RouteFakeController();
    fitRoute(c.asController(), twoLevelRoute(), { reducedMotion: true, durationMs: 900 });
    expect(argOf(c, 0, 1).duration).toBe(0);
    vi.stubGlobal('matchMedia', () => ({ matches: true }));
    fitRoute(c.asController(), twoLevelRoute());
    expect(argOf(c, 1, 1).duration).toBe(0);
    fitRoute(c.asController(), twoLevelRoute(), { reducedMotion: false });
    expect(argOf(c, 2, 1).duration).toBe(600);
  });

  it('out-of-range index throws RangeError', () => {
    const c = new RouteFakeController();
    expect(() => focusManeuver(c.asController(), [], 0)).toThrow(RangeError);
    const list = [maneuver({ levelId: 'L0', position: [0, 0] })];
    expect(() => focusManeuver(c.asController(), list, -1)).toThrow(RangeError);
    expect(() => focusManeuver(c.asController(), list, 1)).toThrow(RangeError);
  });
});
