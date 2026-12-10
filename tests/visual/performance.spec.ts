import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { deltaE } from './sample.js';
import type { Rgb } from './sample.js';

async function open(page: Page, query: string): Promise<void> {
  await page.goto(`/?harness=1&${query}`);
  await page.waitForFunction(() => document.documentElement.dataset.wayfindReady === 'true', null, { timeout: 60_000 });
}

/** A coarse grid of canvas colours, read in one round trip. */
function grid(page: Page): Promise<Rgb[]> {
  return page.evaluate(() => {
    const w = window.__wayfind;
    if (!w) throw new Error('harness missing');
    const out: Array<[number, number, number]> = [];
    for (let y = 60; y < 760; y += 70) {
      for (let x = 60; x < 1240; x += 100) {
        const [r = 0, g = 0, b = 0] = w.sample(x, y);
        out.push([r, g, b]);
      }
    }
    return out;
  });
}

/** Style layers that draw at the current zoom: in range and not hidden. */
function visibleLayerCount(page: Page): Promise<number> {
  return page.evaluate(() => {
    const w = window.__wayfind;
    if (!w) throw new Error('harness missing');
    const zoom = w.map.getZoom();
    return w.map.getStyle().layers.filter((l) => zoom >= (l.minzoom ?? 0) && zoom <= (l.maxzoom ?? 24) && l.layout?.visibility !== 'none').length;
  });
}

test.describe('performance (P8)', () => {
  test('B6: a scene with labels and a route adds at most 60 visible layers, at every zoom of the tour', async ({ page }) => {
    await open(page, 'scene=G13&theme=light');
    for (const zoom of [16, 17.5, 19, 21]) {
      await page.evaluate(async (z) => {
        const w = window.__wayfind;
        w?.map.jumpTo({ zoom: z });
        await w?.ready();
      }, zoom);
      expect(await visibleLayerCount(page)).toBeLessThanOrEqual(60);
    }
    await open(page, 'scene=G21&theme=light');
    expect(await visibleLayerCount(page)).toBeLessThanOrEqual(60);
  });

  test('B5: blocks appear at zoom 17 and rims at zoom 18.5, and not before', async ({ page }) => {
    await open(page, 'scene=G08a&theme=light');
    const rendered = (layer: string): Promise<number> =>
      page.evaluate((id) => window.__wayfind?.map.queryRenderedFeatures(undefined, { layers: [id] }).length ?? -1, layer);
    const at = async (zoom: number): Promise<void> => {
      await page.evaluate(async (z) => {
        window.__wayfind?.map.jumpTo({ zoom: z });
        await window.__wayfind?.ready();
      }, zoom);
    };
    await at(16.8);
    expect(await rendered('wf-unit-wall')).toBe(0);
    expect(await rendered('wf-unit-footprint')).toBeGreaterThan(0);
    await at(17.2);
    expect(await rendered('wf-unit-wall')).toBeGreaterThan(0);
    expect(await rendered('wf-unit-roof')).toBe(0);
    await at(18.7);
    expect(await rendered('wf-unit-roof')).toBeGreaterThan(0);
  });

  test('B2: venue data built ahead of time draws the same as venue data derived at runtime', async ({ page }) => {
    await open(page, 'scene=G02&theme=light');
    const runtime = await grid(page);
    const counts = await page.evaluate(() => ['wf-units', 'wf-roofs'].map((id) => window.__wayfind?.map.querySourceFeatures(id).length ?? 0));
    await open(page, 'scene=G02&theme=light&precomputed=1');
    const built = await grid(page);
    const builtCounts = await page.evaluate(() => ['wf-units', 'wf-roofs'].map((id) => window.__wayfind?.map.querySourceFeatures(id).length ?? 0));
    expect(builtCounts).toEqual(counts);
    // The fixture's footprints are already clean, so the two draws agree everywhere the 2 cm tolerance can reach.
    const apart = runtime.filter((pixel, i) => deltaE(pixel, built[i] ?? pixel) > 3);
    expect(apart.length).toBeLessThanOrEqual(Math.ceil(runtime.length * 0.03));
  });

  test('B7: a lost WebGL context is restored and the map draws the same again', async ({ page }) => {
    await open(page, 'scene=G02&theme=light');
    const before = await grid(page);
    const restored = await page.evaluate(async () => {
      const w = window.__wayfind;
      if (!w) throw new Error('harness missing');
      const canvas = w.map.getCanvas();
      const gl = canvas.getContext('webgl2') ?? canvas.getContext('webgl');
      const lose = gl?.getExtension('WEBGL_lose_context');
      if (!lose) return 'no WEBGL_lose_context';
      const events: string[] = [];
      canvas.addEventListener('webglcontextlost', () => events.push('lost'));
      canvas.addEventListener('webglcontextrestored', () => events.push('restored'));
      lose.loseContext();
      await new Promise((resolve) => setTimeout(resolve, 100));
      lose.restoreContext();
      await new Promise((resolve) => setTimeout(resolve, 100));
      w.map.triggerRepaint();
      await w.ready();
      return events.join(',');
    });
    expect(restored).toBe('lost,restored');
    const after = await grid(page);
    expect(after.filter((pixel, i) => deltaE(pixel, before[i] ?? pixel) > 3)).toHaveLength(0);
  });

  test('tiers: low turns MSAA off and caps the pixel ratio, high keeps both', async ({ page }) => {
    const attributes = (): Promise<{ antialias: boolean | undefined; ratio: number; tier: string | null }> =>
      page.evaluate(() => {
        const w = window.__wayfind;
        if (!w) throw new Error('harness missing');
        const canvas = w.map.getCanvas();
        const gl = canvas.getContext('webgl2') ?? canvas.getContext('webgl');
        return { antialias: gl?.getContextAttributes()?.antialias, ratio: w.map.getPixelRatio(), tier: w.controller.getQualityTier() };
      });
    await open(page, 'scene=G02&theme=light&quality=low');
    expect(await attributes()).toEqual({ antialias: false, ratio: 1, tier: 'low' });
    await open(page, 'scene=G02&theme=light&quality=high');
    expect(await attributes()).toMatchObject({ antialias: true, tier: 'high' });
  });
});
