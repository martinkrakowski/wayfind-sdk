import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { openScene } from './sample.js';

type Pad = { top: number; right: number; bottom: number; left: number };

const PADDINGS: Array<[string, Pad]> = [
  ['no padding', { top: 0, right: 0, bottom: 0, left: 0 }],
  ['bottom sheet', { top: 40, right: 20, bottom: 300, left: 20 }],
  ['side panel', { top: 20, right: 20, bottom: 20, left: 360 }],
];
/** Sub-pixel slack on a 16 px margin. */
const SLACK = 1;

// Goldens for the camera scenes (G23, G24) are part of the generic scene loop in cartography.spec.ts.

// ---- M3: after any framing call settles, every target projects inside the padded rectangle with 16 px to spare ----
/** For each framing call, how far its worst target point sits outside the padded rectangle minus the margin (0 or less is inside). */
function overflow(page: Page, padding: Pad, view: 'step' | 'walking'): Promise<Record<string, number>> {
  return page.evaluate(
    async ([pad, stepView]) => {
      const w = window.__wayfind;
      if (!w) throw new Error('harness missing');
      const { camera, map, venue } = w;
      camera.setPadding(pad as Pad, { reframe: false });
      const box = map.getContainer();
      const outside = (points: ReadonlyArray<readonly [number, number]>): number => {
        const p = pad as Pad;
        const margin = 16;
        const worst = points.map((pt) => {
          const s = map.project([pt[0], pt[1]]);
          return Math.max(p.left + margin - s.x, s.x - (box.clientWidth - p.right - margin), p.top + margin - s.y, s.y - (box.clientHeight - p.bottom - margin));
        });
        return Math.max(...worst);
      };
      const out: Record<string, number> = {};
      const [west, south, east, north] = venue.bounds('level-l1');
      await camera.frameVenue({ animate: false });
      out.venue = outside([[west, south], [east, south], [east, north], [west, north]]);

      await camera.frameUnit('sp-oakmere-optical', { animate: false });
      const shape = venue.space('sp-oakmere-optical')?.geometry;
      const ring = shape?.type === 'Polygon' ? (shape.coordinates[0] ?? []) : [];
      out.unit = outside(ring.map((c) => [c[0] ?? 0, c[1] ?? 0] as const));

      const route = await w.routeBetween('sp-aldermoor-fenwick', 'sp-oakmere-optical');
      camera.setRoute(route);
      await camera.frameRoute({ animate: false });
      out.route = outside(route.legs.flatMap((leg) => leg.segments.flatMap((s) => s.coordinates.map((c) => [c[0], c[1]] as const))));

      const steps = w.stepPoints(route);
      for (const index of [0, 1]) {
        await camera.frameStep(index, { view: stepView, animate: false });
        out[`step ${index}`] = outside(steps.slice(index, index + 2));
      }
      return out;
    },
    [padding, view] as const,
  );
}

test.describe('M3 padding-aware framing', () => {
  for (const [name, padding] of PADDINGS) {
    for (const view of ['step', 'walking'] as const) {
      test(`${name}, ${view} view`, async ({ page }) => {
        await openScene(page, 'G24', 'light');
        const result = await overflow(page, padding, view);
        for (const [call, value] of Object.entries(result)) expect(value, `${call} is ${value.toFixed(1)} px past the margin`).toBeLessThanOrEqual(SLACK);
      });
    }
  }
});

// ---- M1, M4: eased, bounded, shortest and capped rotation ----
test('M1 and M4: frameVenue turning 170 degrees is eased, within 1200 ms, short way, no overshoot', async ({ page }) => {
  await openScene(page, 'G24', 'light');
  const result = await page.evaluate(async () => {
    const w = window.__wayfind;
    if (!w) throw new Error('harness missing');
    w.camera.setMotion('full');
    w.camera.setPadding({ top: 0, right: 0, bottom: 0, left: 0 }, { reframe: false });
    w.map.jumpTo({ bearing: 350, zoom: 17, pitch: 45 });
    await w.ready();
    const samples: Array<{ t: number; bearing: number }> = [];
    const t0 = performance.now();
    const onMove = (): void => void samples.push({ t: performance.now() - t0, bearing: w.map.getBearing() });
    w.map.on('move', onMove);
    // The duration the director asks MapLibre for. It is the move's contract; the wall clock also holds the renderer.
    const scheduled: number[] = [];
    const easeTo = w.map.easeTo.bind(w.map);
    w.map.easeTo = (options, eventData) => {
      scheduled.push(options.duration ?? Number.NaN);
      return easeTo(options, eventData);
    };
    await w.camera.frameVenue({ bearing: 160 });
    const ms = performance.now() - t0;
    w.map.off('move', onMove);
    w.map.easeTo = easeTo;
    return { samples, ms, scheduled };
  });
  // 350 -> 160 is 170 degrees the short way (through north) against 190 the other way; path is degrees turned so far.
  const path = result.samples.map((s) => ((s.bearing - 350 + 540) % 360) - 180);
  expect(result.ms).toBeGreaterThanOrEqual(250);
  // The 1200 ms maximum wins over the rate cap, so the scheduled duration is within the token range.
  expect(result.scheduled).toHaveLength(1);
  expect(result.scheduled[0]).toBeGreaterThanOrEqual(250);
  expect(result.scheduled[0]).toBeLessThanOrEqual(1200);
  // The wall clock adds frame time. Software GL on a two-core runner takes seconds per frame at pitch 45, so only
  // a generous ceiling is left here; the motion's own length is the scheduled duration above.
  expect(result.ms).toBeLessThanOrEqual(10_000);
  // Monotone, never past the target, never back.
  for (let i = 1; i < path.length; i++) expect(path[i] ?? 0).toBeGreaterThanOrEqual((path[i - 1] ?? 0) - 1e-6);
  expect(Math.max(...path)).toBeLessThanOrEqual(170 + 1e-3);
  expect(path.at(-1) ?? 0).toBeGreaterThan(169);
  // Eased, not linear: the middle of the curve departs from the straight line.
  const total = result.samples.at(-1)?.t ?? 1;
  const deviation = Math.max(...result.samples.map((s, i) => Math.abs((path[i] ?? 0) / 170 - s.t / total)));
  expect(deviation).toBeGreaterThan(0.05);
});

// ---- M6: interruption ----
test('M6: a new command takes over from where the camera is, with no jump over 2 px', async ({ page }) => {
  await openScene(page, 'G24', 'light');
  const gap = await page.evaluate(async () => {
    const w = window.__wayfind;
    if (!w) throw new Error('harness missing');
    w.camera.setMotion('full');
    w.map.jumpTo({ zoom: 17, bearing: 0, pitch: 45 });
    await w.ready();
    const probe = w.map.unproject([w.map.getContainer().clientWidth / 2, w.map.getContainer().clientHeight / 2]);
    const positions: Array<{ x: number; y: number }> = [];
    const record = (): void => {
      const p = w.map.project(probe);
      positions.push({ x: p.x, y: p.y });
    };
    const frame = (): Promise<void> => new Promise((resolve) => requestAnimationFrame(() => resolve()));
    const first = w.camera.frameVenue({ bearing: 120 });
    for (let i = 0; i < 12; i++) {
      await frame();
      record();
    }
    const before = positions.at(-1) ?? { x: 0, y: 0 };
    const second = w.camera.frameUnit('sp-oakmere-optical');
    // The old move is cancelled at once and the new one starts after the controller's ready: nothing may have moved yet.
    await Promise.resolve();
    await Promise.resolve();
    record();
    const after = positions.at(-1) ?? before;
    const gap = Math.hypot(after.x - before.x, after.y - before.y);
    // Then the new move must start from rest, not from the old target.
    await frame();
    record();
    const next = positions.at(-1) ?? after;
    const firstFrame = Math.hypot(next.x - after.x, next.y - after.y);
    await first;
    w.camera.destroy();
    void second;
    return { gap, firstFrame };
  });
  expect(gap.gap).toBeLessThanOrEqual(2);
  expect(gap.firstFrame).toBeLessThanOrEqual(2 + 1);
});

test('M6: a user drag stops the running move and its promise settles', async ({ page }) => {
  await openScene(page, 'G24', 'light');
  await page.evaluate(() => {
    const w = window.__wayfind;
    if (!w) throw new Error('harness missing');
    w.camera.setMotion('full');
    w.map.jumpTo({ zoom: 16, bearing: 0, pitch: 45 });
    const flag = window as unknown as { __done?: boolean };
    flag.__done = false;
    void w.camera.frameVenue({ bearing: 200 }).then(() => (flag.__done = true));
  });
  await page.mouse.move(640, 300);
  await page.mouse.down();
  await page.mouse.move(700, 340, { steps: 4 });
  await page.mouse.up();
  await page.waitForFunction(() => (window as unknown as { __done?: boolean }).__done === true, null, { timeout: 500 });
});

// ---- M7, M8: reduced motion and idle ----
test.describe('reduced motion', () => {
  test.use({ reducedMotion: 'reduce' });

  test('M7: framing changes the camera in one frame, with real media emulation', async ({ page }) => {
    await openScene(page, 'G24', 'light');
    const result = await page.evaluate(async () => {
      const w = window.__wayfind;
      if (!w) throw new Error('harness missing');
      w.camera.setMotion('auto');
      w.map.jumpTo({ zoom: 16, bearing: 0, pitch: 30 });
      await w.ready();
      let moves = 0;
      const onMove = (): void => void (moves += 1);
      w.map.on('move', onMove);
      const t0 = performance.now();
      await w.camera.frameUnit('sp-oakmere-optical');
      const ms = performance.now() - t0;
      w.map.off('move', onMove);
      return { moves, ms, reduced: w.camera.policy.reduced };
    });
    expect(result.reduced).toBe(true);
    expect(result.moves).toBe(1);
    expect(result.ms).toBeLessThan(200);
  });

  test('M7: an explicit full mode still animates under the OS setting', async ({ page }) => {
    await openScene(page, 'G24', 'light');
    const moves = await page.evaluate(async () => {
      const w = window.__wayfind;
      if (!w) throw new Error('harness missing');
      w.camera.setMotion('full');
      w.map.jumpTo({ zoom: 16, bearing: 0, pitch: 30 });
      await w.ready();
      let count = 0;
      const onMove = (): void => void (count += 1);
      w.map.on('move', onMove);
      await w.camera.frameUnit('sp-oakmere-optical');
      w.map.off('move', onMove);
      return count;
    });
    expect(moves).toBeGreaterThan(3);
  });
});

test('M8: with nothing animating the map issues no repaints', async ({ page }) => {
  await openScene(page, 'G24', 'light');
  const renders = await page.evaluate(async () => {
    const w = window.__wayfind;
    if (!w) throw new Error('harness missing');
    w.camera.setMotion('full');
    await w.camera.frameUnit('sp-oakmere-optical');
    await w.ready();
    let count = 0;
    const onRender = (): void => void (count += 1);
    w.map.on('render', onRender);
    await new Promise((resolve) => setTimeout(resolve, 1500));
    w.map.off('render', onRender);
    return count;
  });
  expect(renders).toBe(0);
});
