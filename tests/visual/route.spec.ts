import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { SCENES } from '../../examples/mall/src/harness/scenes.js';
import { darkTheme, lightTheme } from '../../packages/maplibre/src/theme/index.js';
import type { WayfindTheme } from '../../packages/maplibre/src/theme/index.js';
import { columnPixels, contrast, deltaE, openScene, parseColor, pixelAt, toHex } from './sample.js';
import type { Rgb, Scheme } from './sample.js';

const IN_CONTAINER = process.env.WAYFIND_VISUAL_DOCKER === '1';
const THEMES: Record<Scheme, WayfindTheme> = { light: lightTheme, dark: darkTheme };
const SCHEMES: Scheme[] = ['light', 'dark'];
const ROUTE_SCENES = SCENES.filter((scene) => scene.route !== undefined);

/** Screen position of the point `t` of the way along the straight stretch between two coordinates of a segment. */
function screenPointOnRoute(page: Page, segment: number, from: number, to: number, t = 0.5): Promise<[number, number]> {
  return page.evaluate(
    ([seg, a, b, f]) => {
      const w = window.__wayfind;
      const coords = w?.currentRoute?.legs.flatMap((leg) => leg.segments)[seg ?? 0]?.coordinates;
      const p = coords?.[a ?? 0];
      const q = coords?.[b ?? 0];
      if (!w || !p || !q) throw new Error('route stretch missing');
      const at = w.map.project([p[0] + (q[0] - p[0]) * (f ?? 0), p[1] + (q[1] - p[1]) * (f ?? 0)]);
      return [at.x, at.y];
    },
    [segment, from, to, t],
  );
}

/** Redraw the scene's route with chevrons off, so a sampled pixel cannot land on one. */
async function withoutChevrons(page: Page, progress: number): Promise<void> {
  await page.evaluate(async (p) => {
    const w = window.__wayfind;
    if (!w?.currentRoute) throw new Error('scene has no route');
    w.route.showRoute(w.currentRoute, { progress: p, showChevrons: false });
    await w.ready();
  }, progress);
}

function blend(under: Rgb, over: string, alpha: number): Rgb {
  const top = parseColor(over);
  return [0, 1, 2].map((i) => (under[i] ?? 0) * (1 - alpha) + (top[i] ?? 0) * alpha) as unknown as Rgb;
}

// ---- Goldens (pixel comparison). Only inside the pinned container; see Dockerfile. ----
test.describe('route goldens', () => {
  test.skip(!IN_CONTAINER, 'goldens run only in the pinned container');
  for (const scene of ROUTE_SCENES) {
    for (const scheme of SCHEMES) {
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

// ---- Numeric assertions. Run anywhere with software GL. ----
for (const scheme of SCHEMES) {
  test.describe(`route numbers, ${scheme}`, () => {
    const theme = THEMES[scheme];
    const { route } = theme.color;

    test('R3 and C7: line and walked colours reach 3:1 against their casing and differ from each other', () => {
      expect(contrast(parseColor(route.line), parseColor(route.casing))).toBeGreaterThanOrEqual(3);
      expect(contrast(parseColor(route.walked), parseColor(route.walkedCasing))).toBeGreaterThanOrEqual(3);
      expect(toHex(parseColor(route.line))).not.toBe(toHex(parseColor(route.walked)));
    });

    test('R1: at an open point the pixel is the route colour', async ({ page }) => {
      await openScene(page, 'G12', scheme);
      await withoutChevrons(page, 0);
      // The long run along the concourse, where no block stands in front of the line.
      const [x, y] = await screenPointOnRoute(page, 0, 3, 4);
      const pixel = await pixelAt(page, x, y);
      expect(deltaE(pixel, route.line), `pixel ${pixel.join(',')}`).toBeLessThanOrEqual(3);
    });

    test('R1 and R2: behind a tall block the route is hidden, and only the x-ray opacity shows through', async ({ page }) => {
      await openScene(page, 'G15', scheme);
      await withoutChevrons(page, 0);
      // A ground line is squashed by the pitch to about 2 px, so read a short column around its centre.
      const [x, y] = await screenPointOnRoute(page, 0, 1, 2);
      const from = Math.round(y) - 3;
      const to = Math.round(y) + 3;
      const shown = await columnPixels(page, Math.round(x), from, to);
      await page.evaluate(async () => {
        window.__wayfind?.map.setLayoutProperty('wf-route-xray', 'visibility', 'none');
        await window.__wayfind?.ready();
      });
      const hidden = await columnPixels(page, Math.round(x), from, to);
      // The row the x-ray covers most is the one that differs most from the same row without it.
      const rows = shown.map((pixel, i) => ({ pixel, under: hidden[i] ?? pixel, change: deltaE(pixel, hidden[i] ?? pixel) }));
      const covered = rows.reduce((best, row) => (row.change > best.change ? row : best));
      expect(deltaE(covered.under, route.line), 'the route itself is under the block').toBeGreaterThan(20);
      expect(deltaE(covered.pixel, route.line), 'the x-ray never paints at full strength').toBeGreaterThan(15);
      expect(deltaE(covered.pixel, blend(covered.under, route.line, theme.opacity.xray))).toBeLessThanOrEqual(6);
    });

    test('R3 and R4: walked and remaining parts take their own colours', async ({ page }) => {
      await openScene(page, 'G13', scheme);
      await withoutChevrons(page, 0.4);
      // First stretch (north entrance down the hall) is walked; the concourse beyond the turn is remaining.
      const [wx, wy] = await screenPointOnRoute(page, 0, 0, 1, 0.5);
      const [rx, ry] = await screenPointOnRoute(page, 0, 4, 5);
      expect(deltaE(await pixelAt(page, wx, wy), route.walked)).toBeLessThanOrEqual(4);
      expect(deltaE(await pixelAt(page, rx, ry), route.line)).toBeLessThanOrEqual(4);
    });

    test('M8: with the sheen off an idle map renders no frames', async ({ page }) => {
      await openScene(page, 'G12', scheme);
      const frames = await page.evaluate(
        () =>
          new Promise<number>((resolve) => {
            const map = window.__wayfind?.map;
            let count = 0;
            map?.on('render', () => (count += 1));
            setTimeout(() => resolve(count), 1000);
          }),
      );
      expect(frames).toBe(0);
    });
  });
}
