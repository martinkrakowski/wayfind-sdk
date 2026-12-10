import type { Page } from '@playwright/test';
import { contrast, deltaE, parseColor, toHex } from '../../packages/maplibre/src/theme/index.js';
import type { Rgb } from '../../packages/maplibre/src/theme/index.js';

export { contrast, deltaE, parseColor, toHex };
export type { Rgb };

export type Scheme = 'light' | 'dark';

/** Open the harness on a scene and wait until it reports ready. */
export async function openScene(page: Page, scene: string, theme: Scheme, dpr = 1): Promise<void> {
  await page.goto(`/?harness=1&scene=${scene}&theme=${theme}&dpr=${dpr}`);
  await page.waitForFunction(() => document.documentElement.dataset.wayfindReady === 'true', null, { timeout: 60_000 });
}

/** Screen position (CSS px) of every ring vertex of a space, lowest on screen first. */
export async function projectedCorners(page: Page, spaceId: string): Promise<Array<[number, number]>> {
  return page.evaluate((id) => {
    const w = window.__wayfind;
    const space = w?.venue.space(id);
    if (!w || !space || space.geometry.type !== 'Polygon') throw new Error(`No polygon space ${id}`);
    const ring = space.geometry.coordinates[0] ?? [];
    return ring.slice(0, -1).map((p): [number, number] => {
      const q = w.map.project([p[0] ?? 0, p[1] ?? 0]);
      return [q.x, q.y];
    });
  }, spaceId);
}

export async function projectedCentre(page: Page, spaceId: string): Promise<[number, number]> {
  return page.evaluate((id) => {
    const w = window.__wayfind;
    const space = w?.venue.space(id);
    if (!w || !space) throw new Error(`No space ${id}`);
    const q = w.map.project([space.center[0], space.center[1]]);
    return [q.x, q.y];
  }, spaceId);
}

export async function pixelAt(page: Page, x: number, y: number): Promise<Rgb> {
  const [r, g, b] = await page.evaluate(([px, py]) => window.__wayfind?.sample(px ?? 0, py ?? 0) ?? [0, 0, 0, 0], [x, y]);
  return [r ?? 0, g ?? 0, b ?? 0];
}

/** Colours down one screen column, read in one round trip. Index 0 is `y0`. */
export async function columnPixels(page: Page, x: number, y0: number, y1: number): Promise<Rgb[]> {
  return page.evaluate(([px, from, to]) => {
    const w = window.__wayfind;
    const out: Array<[number, number, number]> = [];
    const step = Math.sign((to ?? 0) - (from ?? 0)) || 1;
    for (let y = from ?? 0; step > 0 ? y <= (to ?? 0) : y >= (to ?? 0); y += step) {
      const [r = 0, g = 0, b = 0] = w?.sample(px ?? 0, y) ?? [];
      out.push([r, g, b]);
    }
    return out;
  }, [x, y0, y1]);
}

/** Colours along one screen row from `x0` to `x1` (either direction). */
export async function rowPixels(page: Page, y: number, x0: number, x1: number): Promise<Rgb[]> {
  return page.evaluate(([py, from, to]) => {
    const w = window.__wayfind;
    const out: Array<[number, number, number]> = [];
    const step = Math.sign((to ?? 0) - (from ?? 0)) || 1;
    for (let x = from ?? 0; step > 0 ? x <= (to ?? 0) : x >= (to ?? 0); x += step) {
      const [r = 0, g = 0, b = 0] = w?.sample(x, py ?? 0) ?? [];
      out.push([r, g, b]);
    }
    return out;
  }, [y, x0, x1]);
}

export interface Run { color: Rgb; length: number }

/** Group consecutive pixels whose channels all stay within `tolerance` of the run's first pixel. */
export function runsOf(pixels: readonly Rgb[], tolerance = 5): Run[] {
  const runs: Run[] = [];
  let first: Rgb | undefined;
  for (const pixel of pixels) {
    const last = runs.at(-1);
    if (last && first && pixel.every((c, i) => Math.abs(c - (first?.[i] ?? 0)) <= tolerance)) {
      last.length += 1;
    } else {
      runs.push({ color: pixel, length: 1 });
      first = pixel;
    }
  }
  return runs;
}
