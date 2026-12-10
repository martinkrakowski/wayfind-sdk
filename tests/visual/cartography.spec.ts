import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { isInteractionScene, SCENES } from '../../examples/mall/src/harness/scenes.js';
import { createTheme, darkTheme, lightTheme } from '../../packages/maplibre/src/theme/index.js';
import type { WayfindTheme } from '../../packages/maplibre/src/theme/index.js';
import { columnPixels, contrast, deltaE, openScene, pixelAt, projectedCentre, projectedCorners, rowPixels, runsOf } from './sample.js';
import type { Scheme } from './sample.js';

const IN_CONTAINER = process.env.WAYFIND_VISUAL_DOCKER === '1';
/** Call inside a describe: goldens run only in the pinned container, so they skip everywhere else. */
function skipOutsideContainer(): void {
  test.skip(!IN_CONTAINER, 'goldens run only in the pinned container');
}

const THEMES: Record<Scheme, WayfindTheme> = { light: lightTheme, dark: darkTheme };
const SCHEMES: Scheme[] = ['light', 'dark'];
const ALL_CATEGORIES = ['unit', 'restroom', 'other', 'nonpublic', 'walkway', 'parking'] as const;

/** Jump with no animation and wait for idle. `centreOn` puts a space's centre in the middle of the screen. */
async function moveCamera(page: Page, camera: { zoom: number; pitch: number; bearing: number; centreOn?: string }): Promise<void> {
  await page.evaluate(async ({ centreOn, ...c }) => {
    const w = window.__wayfind;
    if (!w) throw new Error('harness missing');
    const space = centreOn === undefined ? undefined : w.venue.space(centreOn);
    w.map.jumpTo(space ? { ...c, center: [space.center[0], space.center[1]] } : c);
    await w.ready();
  }, camera);
}

// ---- Goldens (pixel comparison). Only inside the pinned container; see Dockerfile. ----
test.describe('goldens', () => {
  skipOutsideContainer();
  for (const scene of SCENES.filter((s) => s.route === undefined && !s.labels && !isInteractionScene(s))) {
    for (const scheme of SCHEMES) {
      // Every scene at 1280x800; scenes marked `phone` also at 390x844, DPR 2.
      const variants = scene.phone ? ['', ' @phone'] : [''];
      for (const tag of variants) {
        test(`${scene.id} ${scheme}${tag}`, async ({ page }, info) => {
          await openScene(page, scene.id, scheme, info.project.name === 'phone' ? 2 : 1);
          await expect(page).toHaveScreenshot(`${scene.id}-${scheme}-${info.project.name}.png`);
        });
      }
    }
  }
});

// ---- Self-test: the suite must notice a deliberately broken theme. ----
const BROKEN = createTheme(lightTheme, { color: { unit: { byCategory: { unit: '#c05050' } } } });

test('self-test: a shifted roof colour fails the colour assertion', async ({ page }) => {
  await openScene(page, 'G07', 'light');
  await page.evaluate(async (theme) => {
    await window.__wayfind?.setTheme(theme);
  }, BROKEN);
  const [x, y] = await projectedCentre(page, 'sw-unit');
  expect(deltaE(await pixelAt(page, x, y), lightTheme.color.unit.byCategory.unit)).toBeGreaterThan(3);
});

test.describe('self-test: goldens', () => {
  skipOutsideContainer();
  test('a shifted roof colour fails the golden', async ({ page }) => {
    await openScene(page, 'G07', 'light');
    await page.evaluate(async (theme) => {
      await window.__wayfind?.setTheme(theme);
    }, BROKEN);
    await expect(page).not.toHaveScreenshot('G07-light-desktop.png');
  });
});

// ---- Numeric assertions. Run anywhere with software GL. ----
for (const scheme of SCHEMES) {
  test.describe(`cartography numbers, ${scheme}`, () => {
    const theme = THEMES[scheme];

    test('C3: roof colour is within dE 3 of its token for every category', async ({ page }) => {
      await openScene(page, 'G07', scheme);
      const failures: string[] = [];
      // Sequential on purpose: one page and one canvas, so the reads cannot run in parallel.
      for (const category of ALL_CATEGORIES) {
        const [x, y] = await projectedCentre(page, `sw-${category}`);
        const pixel = await pixelAt(page, x, y);
        const diff = deltaE(pixel, theme.color.unit.byCategory[category]);
        if (diff > 3) failures.push(`${category}: dE ${diff.toFixed(2)} (pixel ${pixel.join(',')})`);
      }
      expect(failures).toEqual([]);
    });

    for (const bearing of [0, 90, 180, 270]) {
      test(`C2: roof and camera-facing wall contrast at bearing ${bearing}`, async ({ page }) => {
        await openScene(page, 'G07', scheme);
        await moveCamera(page, { zoom: 20.2, pitch: 50, bearing, centreOn: 'sw-unit' });
        const corners = await projectedCorners(page, 'sw-unit');
        const [a, b] = [...corners].sort((p, q) => q[1] - p[1]);
        if (!a || !b) throw new Error('no corners');
        const x = Math.round((a[0] + b[0]) / 2);
        const baseY = Math.round((a[1] + b[1]) / 2);
        const runs = runsOf(await columnPixels(page, x, baseY - 3, baseY - 80)).filter((r) => r.length >= 4);
        const [wall, roof] = runs;
        if (!wall || !roof) throw new Error(`expected a wall run and a roof run, got ${runs.length}`);
        expect(contrast(wall.color, roof.color)).toBeGreaterThanOrEqual(1.25);
      });
    }

    test('C4: rim at least 1 px wide at zoom 19 and 1.3:1 against its roof', async ({ page }) => {
      await openScene(page, 'G07', scheme);
      await moveCamera(page, { zoom: 22, pitch: 0, bearing: 0, centreOn: 'sw-unit' });
      const edge = async (): Promise<{ y: number; right: number }> => {
        const corners = await projectedCorners(page, 'sw-unit');
        const xs = corners.map((c) => c[0]);
        const [, y] = await projectedCentre(page, 'sw-unit');
        return { y: Math.round(y), right: Math.round(Math.max(...xs)) };
      };
      const near = await edge();
      const detail = runsOf(await rowPixels(page, near.y, near.right - 20, near.right + 200), 4).filter((r) => r.length >= 4);
      const [roofRun, rimRun, floorRun] = detail;
      if (!roofRun || !rimRun || !floorRun) throw new Error(`expected roof, rim and floor runs at zoom 22, got ${detail.length}`);
      expect(contrast(rimRun.color, roofRun.color)).toBeGreaterThanOrEqual(1.3);

      await moveCamera(page, { zoom: 19, pitch: 0, bearing: 0, centreOn: 'sw-unit' });
      const far = await edge();
      const row = await rowPixels(page, far.y, far.right - 8, far.right + 40);
      const rimPixels = row.filter((p) => deltaE(p, rimRun.color) < Math.min(deltaE(p, roofRun.color), deltaE(p, floorRun.color)));
      expect(rimPixels.length).toBeGreaterThanOrEqual(1);
    });

    test('C9: theme switch is cheap, needs no style reload and never shows a blank frame', async ({ page }) => {
      await openScene(page, 'G07', scheme);
      const other: Scheme = scheme === 'light' ? 'dark' : 'light';
      const result = await page.evaluate(async (next) => {
        const w = window.__wayfind;
        if (!w) throw new Error('harness missing');
        const frame = (): Promise<number> => {
          const start = performance.now();
          return new Promise((resolve) => {
            w.map.once('render', () => resolve(performance.now() - start));
            w.map.triggerRepaint();
          });
        };
        const baseline = await frame();
        await w.ready();

        let reloads = 0;
        let blank = 0;
        let sourceEvents = 0;
        w.map.on('data', (e) => {
          if (e.dataType === 'source') sourceEvents += 1;
        });
        const probes: Array<[number, number]> = [[40, 40], [640, 400], [1200, 760], [300, 600], [900, 200]];
        w.map.on('style.load', () => (reloads += 1));
        // Registered first, so the timing is taken before the probes below read pixels back.
        const start = performance.now();
        const firstFrame = new Promise<number>((resolve) => w.map.once('render', () => resolve(performance.now() - start)));
        w.map.on('render', () => {
          if (probes.some(([x, y]) => w.sample(x, y)[3] === 0)) blank += 1;
        });
        // Every 2D canvas the switch creates must be read in software (`willReadFrequently`). A read-back from a
        // GPU-backed canvas waits for the GPU to go idle: 47 to 620 ms per switch while the map was drawing.
        const gpuCanvases: string[] = [];
        const getContext = HTMLCanvasElement.prototype.getContext;
        HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, attributes?: { willReadFrequently?: boolean }) {
          if (type === '2d' && attributes?.willReadFrequently !== true) gpuCanvases.push(new Error('2d canvas').stack ?? '');
          return getContext.call(this, type, attributes as never);
        } as typeof getContext;
        w.controller.setTheme(next);
        HTMLCanvasElement.prototype.getContext = getContext;
        const applyMs = performance.now() - start;
        const frameMs = await firstFrame;
        await w.ready();
        return { applyMs, frameMs, baselineMs: baseline, reloads, blank, sourceEvents, gpuCanvases: gpuCanvases.length };
      }, other);
      expect(result.reloads).toBe(0);
      expect(result.blank).toBe(0);
      expect(result.gpuCanvases).toBe(0);
      // The change itself is a few property updates and some CPU drawing: 1 to 2 ms on real Chromium, no matter the
      // renderer, so the limit holds inside the emulated container too. (It was flaky there because the switch
      // waited on the GPU; see the check above and docs/perf/2026-12-10-p8.md.)
      expect(result.applyMs).toBeLessThanOrEqual(100);
      // The category colours are data-driven, so MapLibre re-lays out each source once (a handful of events, never one per frame).
      expect(result.sourceEvents).toBeLessThanOrEqual(12);
      // The first frame after the switch is rasterised by the software renderer, which the container emulates on
      // another CPU architecture at a fraction of the speed. Only a native run says anything about it; device
      // frame times are measured by `npm run perf:tour` and recorded in docs/perf/.
      if (!IN_CONTAINER) expect(result.frameMs).toBeLessThanOrEqual(400);
      const [x, y] = await projectedCentre(page, 'sw-unit');
      expect(deltaE(await pixelAt(page, x, y), THEMES[other].color.unit.byCategory.unit)).toBeLessThanOrEqual(3);
    });
  });
}

test('C1: adjacent shop units are separated by a visible edge at pitch 0 and 45', async ({ page }) => {
  await openScene(page, 'G08b', 'light');
  // Two units of one category that share a vertical party wall, found from the venue data.
  const wall = await page.evaluate(() => {
    const w = window.__wayfind;
    if (!w) throw new Error('harness missing');
    const boxes = w.venue.spacesOnLevel('level-l1').filter((sp) => sp.category === 'unit' && sp.geometry.type === 'Polygon').map((sp) => {
      const ring = sp.geometry.type === 'Polygon' ? (sp.geometry.coordinates[0] ?? []) : [];
      const xs = ring.map((c) => c[0] ?? 0);
      const ys = ring.map((c) => c[1] ?? 0);
      return { minX: Math.min(...xs), maxX: Math.max(...xs), minY: Math.min(...ys), maxY: Math.max(...ys) };
    });
    for (const a of boxes) {
      const b = boxes.find((o) => Math.abs(o.minX - a.maxX) < 1e-7 && Math.min(a.maxY, o.maxY) - Math.max(a.minY, o.minY) > 3e-5);
      if (b) return [a.maxX, (Math.max(a.minY, b.minY) + Math.min(a.maxY, b.maxY)) / 2] as [number, number];
    }
    return null;
  });
  if (!wall) throw new Error('fixture has no two adjacent units');
  // Sequential on purpose: each pitch re-points the one camera before it is read.
  for (const pitch of [0, 45]) {
    await page.evaluate(async ([lng, lat, p]) => {
      const w = window.__wayfind;
      if (!w) throw new Error('harness missing');
      w.map.jumpTo({ center: [lng ?? 0, lat ?? 0], zoom: 20.5, pitch: p ?? 0, bearing: 0 });
      await w.ready();
    }, [wall[0], wall[1], pitch]);
    const [cx, cy] = await page.evaluate(() => {
      const c = window.__wayfind?.map.getCenter();
      const q = c ? window.__wayfind?.map.project(c) : undefined;
      return [q?.x ?? 0, q?.y ?? 0];
    });
    const row = await rowPixels(page, Math.round(cy ?? 0), Math.round((cx ?? 0) - 30), Math.round((cx ?? 0) + 30));
    const roof = row[0];
    if (!roof) throw new Error('no pixels');
    const edge = row.filter((pixel) => contrast(pixel, roof) >= 1.3);
    expect(edge.length, `pitch ${pitch}`).toBeGreaterThanOrEqual(1);
  }
});
