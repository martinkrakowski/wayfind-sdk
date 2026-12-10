import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { FLOOR_SCENES } from '../../examples/mall/src/harness/scenes.js';
import { darkTheme, lightTheme } from '../../packages/maplibre/src/theme/index.js';
import type { WayfindTheme } from '../../packages/maplibre/src/theme/index.js';
import { deltaE, openScene, pixelAt } from './sample.js';
import type { Scheme } from './sample.js';

const IN_CONTAINER = process.env.WAYFIND_VISUAL_DOCKER === '1';
const THEMES: Record<Scheme, WayfindTheme> = { light: lightTheme, dark: darkTheme };
const SCHEMES: Scheme[] = ['light', 'dark'];
const L2 = 'level-l2';

// ---- Goldens: only inside the pinned container; see Dockerfile. ----
test.describe('floor goldens', () => {
  // Skipped outside the container: pixels are only reproducible under the pinned software GL.
  test.skip(!IN_CONTAINER, 'goldens run only in the pinned container');
  for (const scene of FLOOR_SCENES) {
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

/** Open a floor scene with motion left to the test: `full` ignores the OS setting, `auto` follows it. */
async function openWithMotion(page: Page, scene: string, scheme: Scheme, motion: 'full' | 'auto'): Promise<void> {
  await page.goto(`/?harness=1&scene=${scene}&theme=${scheme}&motion=${motion}`);
  await page.waitForFunction(() => document.documentElement.dataset.wayfindReady === 'true', null, { timeout: 60_000 });
}

// ---- Numeric assertions. Run anywhere with software GL. ----
for (const scheme of SCHEMES) {
  test.describe(`floor numbers, ${scheme}`, () => {
    const theme = THEMES[scheme];

    test('F3: the level below shows through the atrium void, and is not a click target', async ({ page }) => {
      await openScene(page, 'G18', scheme);
      const atrium = await page.evaluate(() => {
        const w = window.__wayfind;
        const space = w?.venue.space('sp-l1-atrium-court');
        if (!w || !space) throw new Error('atrium missing');
        const at = w.map.project([space.center[0], space.center[1]]);
        return [at.x, at.y] as [number, number];
      });
      const withGhost = await pixelAt(page, atrium[0], atrium[1]);
      await page.evaluate(async () => {
        window.__wayfind?.map.setPaintProperty('wf-ghost-floor~level-l1', 'fill-layer-opacity', 0);
        await window.__wayfind?.ready();
      });
      const withoutGhost = await pixelAt(page, atrium[0], atrium[1]);
      expect(deltaE(withGhost, withoutGhost), 'the ghost changes the void').toBeGreaterThan(1);
      const hit = await page.evaluate(() => {
        const w = window.__wayfind;
        const point = w?.map.project(w.map.getCenter());
        if (!w || !point) throw new Error('harness missing');
        const layers = ['wf-unit-roof', 'wf-unit-roof-lod', 'wf-unit-wall', 'wf-unit-footprint', 'wf-unit-flat'].map((id) => `${id}~level-l2`);
        return w.map.queryRenderedFeatures([point.x, point.y], { layers }).map((f) => String(f.properties?.levelId));
      });
      expect(hit.every((levelId) => levelId === L2)).toBe(true);
    });

    test('F1: a floor switch finishes in 350 ms and never shows both floors whole or neither', async ({ page }) => {
      await openWithMotion(page, 'G18', scheme, 'full');
      const result = await page.evaluate(async () => {
        const w = window.__wayfind;
        if (!w?.floors) throw new Error('scene has no floors');
        const read = (level: string): number => Number(w.map.getPaintProperty(`wf-unit-wall~${level}`, 'fill-extrusion-opacity'));
        const samples: Array<[number, number]> = [];
        const times: number[] = [];
        const done = w.floors.setFloor('level-l1');
        let finished = false;
        done.then(() => {
          finished = true;
        });
        const tick = (now: number): void => {
          samples.push([read('level-l1'), read('level-l2')]);
          times.push(now);
          if (!finished) requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
        await done;
        return { samples, times };
      });
      // Software GL can take a long time over one frame, so measure the animation's own clock: the last frame that
      // still showed the old floor must have started within the 350 ms budget of the first.
      const last = result.samples.findLastIndex(([a, b]) => a < 1 && b > 0 && b < 1);
      expect((result.times[last] ?? 0) - (result.times[0] ?? 0)).toBeLessThanOrEqual(350);
      for (const [a, b] of result.samples) {
        expect(a + b).toBeGreaterThan(0.99);
        expect(a === 1 && b === 1).toBe(false);
      }
    });

    test('M7: under reduced motion the switch is a fade of 150 ms or less, with no slide', async ({ page }) => {
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await openWithMotion(page, 'G18', scheme, 'auto');
      const result = await page.evaluate(async () => {
        const w = window.__wayfind;
        if (!w?.floors) throw new Error('scene has no floors');
        const slides: string[] = [];
        const frames: Array<{ time: number; opacity: number }> = [];
        const done = w.floors.setFloor('level-l1');
        let finished = false;
        done.then(() => {
          finished = true;
        });
        const tick = (now: number): void => {
          slides.push(JSON.stringify(w.map.getPaintProperty('wf-unit-wall~level-l1', 'fill-extrusion-translate')));
          frames.push({ time: now, opacity: Number(w.map.getPaintProperty('wf-unit-wall~level-l1', 'fill-extrusion-opacity')) });
          if (!finished) requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
        await done;
        return { slides, frames };
      });
      // The last frame that still showed a partial fade started within 150 ms of the first (frame cost on software GL is not the animation's).
      const partial = result.frames.filter((frame) => frame.opacity > 0 && frame.opacity < 1);
      expect((partial.at(-1)?.time ?? 0) - (result.frames[0]?.time ?? 0)).toBeLessThanOrEqual(150);
      expect(new Set(result.slides)).toEqual(new Set(['[0,0]']));
    });

    test('F2: going up and going down slide the incoming floor in from opposite sides', async ({ page }) => {
      await openWithMotion(page, 'G18', scheme, 'full');
      const slides = await page.evaluate(async () => {
        const w = window.__wayfind;
        if (!w?.floors) throw new Error('scene has no floors');
        const firstSlide = async (target: string, watch: string): Promise<number> => {
          const done = w.floors?.setFloor(target);
          const seen: number[] = [];
          await new Promise<void>((resolve) => {
            const tick = (): void => {
              const slide = w.map.getPaintProperty(`wf-unit-wall~${watch}`, 'fill-extrusion-translate') as [number, number];
              if (slide[1] !== 0) seen.push(slide[1]);
              if (seen.length >= 1) resolve();
              else requestAnimationFrame(tick);
            };
            requestAnimationFrame(tick);
          });
          await done;
          return seen[0] ?? 0;
        };
        const down = await firstSlide('level-l1', 'level-l1');
        const up = await firstSlide('level-l2', 'level-l2');
        return { down, up };
      });
      expect(slides.down).toBeLessThan(0);
      expect(slides.up).toBeGreaterThan(0);
    });

    test('F1: ten quick switches settle on the last floor, none left half faded', async ({ page }) => {
      await openWithMotion(page, 'G18', scheme, 'full');
      const final = await page.evaluate(async () => {
        const w = window.__wayfind;
        if (!w?.floors) throw new Error('scene has no floors');
        const order = ['level-l1', 'level-l2', 'level-p1', 'level-l1', 'level-l2', 'level-l1', 'level-p1', 'level-l2', 'level-l1', 'level-l2'];
        let longest = 0;
        let last = performance.now();
        const measure = (): void => {
          const now = performance.now();
          longest = Math.max(longest, now - last);
          last = now;
          requestAnimationFrame(measure);
        };
        requestAnimationFrame(measure);
        for (const id of order) {
          w.floors.setFloor(id);
          await new Promise((resolve) => setTimeout(resolve, 60));
        }
        await w.floors.settled();
        const read = (level: string): number => Number(w.map.getPaintProperty(`wf-unit-wall~${level}`, 'fill-extrusion-opacity'));
        return { floor: w.floors.getFloor(), opacities: ['level-p1', 'level-l1', 'level-l2'].map(read), longest };
      });
      expect(final.floor).toBe(L2);
      expect(final.opacities).toEqual([0, 0, 1]);
      test.info().annotations.push({ type: 'longest frame (ms), software GL', description: final.longest.toFixed(1) });
    });

    test('F4: connectors are drawn as three distinct forms', async ({ page }) => {
      await openScene(page, 'G19', scheme);
      const forms = await page.evaluate(() => {
        const w = window.__wayfind;
        if (!w) throw new Error('harness missing');
        const features = w.map.querySourceFeatures('wf-connectors');
        const kinds = new Map<string, Set<string>>();
        for (const f of features) {
          const heights = kinds.get(String(f.properties?.kind)) ?? new Set<string>();
          heights.add(`${f.properties?.base}-${f.properties?.top}`);
          kinds.set(String(f.properties?.kind), heights);
        }
        return Object.fromEntries([...kinds].map(([kind, heights]) => [kind, heights.size]));
      });
      expect(Object.keys(forms).sort((a, b) => a.localeCompare(b))).toEqual(['elevator', 'escalator', 'stairs']);
      // A shaft has one height; runs of treads have one height per tread.
      expect(forms.elevator).toBeLessThanOrEqual(1);
      expect(forms.stairs).toBeGreaterThan(1);
      expect(forms.escalator).toBeGreaterThan(1);
      expect(theme.color.connector.elevator).not.toBe(theme.color.connector.escalator);
    });

    test('F5: the stacked view lifts every level and keeps the route whole', async ({ page }) => {
      await openScene(page, 'G20', scheme);
      const stacked = await page.evaluate(() => {
        const w = window.__wayfind;
        if (!w?.floors || !w.currentRoute) throw new Error('scene has no floors or route');
        const ribbon = w.map.querySourceFeatures('wf-route-ribbon');
        return {
          mode: w.floors.getFloorMode(),
          altitudes: ['level-p1', 'level-l1', 'level-l2'].map((id) => w.floors?.getAltitude(id)),
          ribbonLevels: [...new Set(ribbon.map((f) => String(f.properties?.levelId)))].sort((a, b) => a.localeCompare(b)),
          routeLevels: [...w.currentRoute.levelIds].sort((a, b) => a.localeCompare(b)),
          lineVisibility: w.map.getLayoutProperty('wf-route-line', 'visibility'),
        };
      });
      expect(stacked.mode).toBe('stacked');
      expect(stacked.altitudes).toEqual([0, theme.elevation.floorSpacing, theme.elevation.floorSpacing * 2]);
      expect(stacked.ribbonLevels).toEqual(stacked.routeLevels);
      expect(stacked.lineVisibility).toBe('none');
    });

    test('F6: selection survives floor changes', async ({ page }) => {
      await openScene(page, 'G18', scheme);
      const selected = await page.evaluate(async () => {
        const w = window.__wayfind;
        if (!w?.floors) throw new Error('scene has no floors');
        const space = w.venue.spacesOnLevel('level-l2').find((s) => s.category === 'unit');
        if (!space) throw new Error('no unit on L2');
        w.controller.setSpaceState(space.id, { selected: true });
        await w.floors.setFloor('level-l1', { animate: false });
        await w.floors.setFloorMode('stacked', { animate: false });
        await w.floors.setFloor('level-l2', { animate: false });
        await w.ready();
        return Boolean(w.map.getFeatureState({ source: 'wf-roofs', id: space.id }).selected);
      });
      expect(selected).toBe(true);
    });
  });
}
