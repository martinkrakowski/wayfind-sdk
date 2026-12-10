import { createPropertyExpression, v8 } from '@maplibre/maplibre-gl-style-spec';
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { SCENES } from '../../examples/mall/src/harness/scenes.js';
import { darkTheme, lightTheme } from '../../packages/maplibre/src/theme/index.js';
import { openScene } from './sample.js';
import type { Scheme } from './sample.js';

const IN_CONTAINER = process.env.WAYFIND_VISUAL_DOCKER === '1';
const SCHEMES: Scheme[] = ['light', 'dark'];
const LABEL_LAYERS = ['wf-label-unit', 'wf-label-amenity', 'wf-label-entrance', 'wf-label-pinned'];
const MAX_TEXT_WIDTH_EM = lightTheme.type.maxWidthEm;

// ---- Goldens: only inside the pinned container; see Dockerfile. ----
test.describe('label goldens', () => {
  test.skip(!IN_CONTAINER, 'goldens run only in the pinned container');
  for (const scene of SCENES.filter((s) => s.labels)) {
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

interface Placed { layer: string; id: string; kind: string }

/** The label features MapLibre placed on screen, one entry per layer and id. */
async function placedLabels(page: Page): Promise<Placed[]> {
  return page.evaluate(() => {
    const w = window.__wayfind;
    if (!w) throw new Error('harness missing');
    const seen = new Map<string, { layer: string; id: string; kind: string }>();
    for (const layer of ['wf-label-unit', 'wf-label-amenity', 'wf-label-entrance', 'wf-label-pinned']) {
      for (const f of w.map.queryRenderedFeatures(undefined, { layers: [layer] })) {
        const id = String(f.properties?.id);
        seen.set(`${layer}/${id}`, { layer, id, kind: String(f.properties?.kind) });
      }
    }
    return [...seen.values()];
  });
}

interface Box { id: string; layer: string; left: number; top: number; right: number; bottom: number }

/** Approximate screen boxes of placed labels: text from measured width and wrap, icons as 24 px squares. */
async function labelBoxes(page: Page, textPx: number): Promise<Box[]> {
  return page.evaluate(
    ({ layers, px, maxEm }) => {
      const w = window.__wayfind;
      if (!w) throw new Error('harness missing');
      const context = document.createElement('canvas').getContext('2d');
      if (!context) throw new Error('no 2d context');
      context.font = `600 ${px}px "Wayfind Sans", system-ui, sans-serif`;
      const zoom = w.map.getZoom();
      const sinPitch = Math.sin((w.map.getPitch() * Math.PI) / 180);
      const boxes: Array<{ id: string; layer: string; left: number; top: number; right: number; bottom: number }> = [];
      const seen = new Set<string>();
      for (const layer of layers) {
        for (const f of w.map.queryRenderedFeatures(undefined, { layers: [layer] })) {
          const key = `${layer}/${f.properties?.id}`;
          if (seen.has(key) || f.geometry.type !== 'Point') continue;
          seen.add(key);
          const [lng = 0, lat = 0] = f.geometry.coordinates;
          const ppm = (512 * 2 ** zoom) / (40_075_016.686 * Math.cos((lat * Math.PI) / 180));
          const at = w.map.project([lng, lat]);
          const y = at.y - Number(f.properties?.height ?? 0) * ppm * sinPitch;
          let width = 24;
          let height = 24;
          if (layer === 'wf-label-unit' || layer === 'wf-label-pinned') {
            // Greedy word wrap at the layer's maximum width, as the label layout does.
            const limit = maxEm * px;
            let line = '';
            const lines: string[] = [];
            for (const word of String(f.properties?.text).split(' ')) {
              const trial = line ? `${line} ${word}` : word;
              if (line && context.measureText(trial).width > limit) {
                lines.push(line);
                line = word;
              } else {
                line = trial;
              }
            }
            lines.push(line);
            width = Math.max(...lines.map((l) => context.measureText(l).width));
            height = lines.length * px * 1.2;
          }
          // 15% smaller than the estimate: MapLibre's own boxes are tighter than a canvas measurement.
          const hw = width * 0.425;
          const hh = height * 0.425;
          boxes.push({ id: String(f.properties?.id), layer, left: at.x - hw, top: y - hh, right: at.x + hw, bottom: y + hh });
        }
      }
      return boxes;
    },
    { layers: LABEL_LAYERS, px: textPx, maxEm: MAX_TEXT_WIDTH_EM },
  );
}

function intersecting(boxes: readonly Box[]): string[] {
  const out: string[] = [];
  for (const [i, a] of boxes.entries()) {
    for (const b of boxes.slice(i + 1)) {
      if (a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top) out.push(`${a.layer}/${a.id} x ${b.layer}/${b.id}`);
    }
  }
  return out;
}

/** The theme's text size at a zoom, floored at 12 px, as the layer computes it. */
function textSizeAt(zoom: number): number {
  const stops = lightTheme.type.unitSizeStops;
  const upper = stops.findIndex(([z]) => z >= zoom);
  if (upper <= 0) return Math.max(12, (upper === 0 ? stops[0] : stops.at(-1))?.[1] ?? 12);
  const [z1, v1] = stops[upper - 1] ?? [0, 12];
  const [z2, v2] = stops[upper] ?? [1, 12];
  return Math.max(12, v1 + ((v2 - v1) * (zoom - z1)) / (z2 - z1));
}

for (const scheme of SCHEMES) {
  test.describe(`label numbers, ${scheme}`, () => {
    test('L1: pinned labels and the anchor tenant are placed, ahead of small-unit text', async ({ page }) => {
      await openScene(page, 'G22', scheme);
      const placed = await placedLabels(page);
      const pinned = placed.filter((p) => p.layer === 'wf-label-pinned').map((p) => p.id);
      expect(pinned).toContain('sp-pretzel-post');
      expect(placed.some((p) => p.layer === 'wf-label-unit' && p.id === 'sp-aldermoor-fenwick')).toBe(true);
      // A pinned unit is drawn by the pinned layer only, never twice.
      expect(placed.filter((p) => p.layer === 'wf-label-unit' && pinned.includes(p.id))).toEqual([]);
    });

    test('L1: amenity icons for restrooms, connectors and entrances are on screen', async ({ page }) => {
      await openScene(page, 'G22', scheme);
      const placed = await placedLabels(page);
      expect(placed.filter((p) => p.layer === 'wf-label-amenity').length).toBeGreaterThanOrEqual(4);
      expect(placed.filter((p) => p.layer === 'wf-label-entrance').length).toBeGreaterThanOrEqual(1);
    });

    test('L2: no two placed labels overlap on screen', async ({ page }) => {
      for (const sceneId of ['G21', 'G22']) {
        await openScene(page, sceneId, scheme);
        const zoom = await page.evaluate(() => window.__wayfind?.map.getZoom() ?? 0);
        const boxes = await labelBoxes(page, textSizeAt(zoom));
        expect(boxes.length).toBeGreaterThan(3);
        expect(intersecting(boxes)).toEqual([]);
      }
    });

    test('L3: a unit label shows only once the unit is wide enough on screen: large units earlier, kiosks later', async ({ page }) => {
      await openScene(page, 'G21', scheme);
      const read = await page.evaluate(() => {
        const w = window.__wayfind;
        if (!w) throw new Error('harness missing');
        const minZoom = (id: string): number => Number(w.map.querySourceFeatures('wf-labels', { filter: ['==', ['get', 'id'], id] })[0]?.properties?.minZoom);
        return { expression: w.map.getLayoutProperty('wf-label-unit', 'text-size') as unknown, anchor: minZoom('sp-aldermoor-fenwick'), kiosk: minZoom('sp-pretzel-post') };
      });
      const parsed = createPropertyExpression(read.expression, 'text-size', v8.layout_symbol['text-size'] as never);
      if (parsed.result !== 'success') throw new Error('the running text-size expression is invalid');
      const sizeAt = (minZoom: number, zoom: number): number => parsed.value.evaluate({ zoom }, { type: 'Point', properties: { minZoom }, id: 1 } as never) as number;
      expect(read.anchor).toBeLessThan(read.kiosk);
      // At the anchor's own zoom plus one band its name is drawn; the kiosk's is still hidden there.
      const zoom = read.anchor + 0.75;
      expect(sizeAt(read.anchor, zoom)).toBeGreaterThanOrEqual(12);
      expect(sizeAt(read.kiosk, zoom)).toBe(0);
      expect(sizeAt(read.kiosk, 23)).toBeGreaterThanOrEqual(12);
    });

    test('L4: every amenity icon image is registered with the map', async ({ page }) => {
      await openScene(page, 'G21', scheme);
      const missing = await page.evaluate(() => {
        const names = ['restroom', 'accessible-restroom', 'elevator', 'escalator', 'stairs', 'entrance', 'parking', 'information', 'atm', 'food', 'first-aid', 'baby-care', 'exit'];
        return names.filter((n) => !window.__wayfind?.map.hasImage(`wf-icon-${n}`));
      });
      expect(missing).toEqual([]);
    });

    test('L5: a marker behind a block fades to 0.4, an always-visible one and one in the open do not', async ({ page }) => {
      await openScene(page, 'G21', scheme);
      const fades = await page.evaluate(async () => {
        const w = window.__wayfind;
        if (!w) throw new Error('harness missing');
        const unit = w.venue.space('sp-aldermoor-fenwick');
        if (unit?.geometry.type !== 'Polygon') throw new Error('no anchor unit');
        const ring = unit.geometry.coordinates[0] ?? [];
        const north = Math.max(...ring.map((p) => p[1] ?? 0));
        const lngs = ring.map((p) => p[0] ?? 0);
        const lng = (Math.min(...lngs) + Math.max(...lngs)) / 2;
        const levelId = unit.levelId;
        // Looking north from the south, the block is in front of a point just behind its far edge.
        w.map.jumpTo({ center: [lng, north], zoom: 20, bearing: 0, pitch: 60 });
        const make = (position: [number, number], rank: 'normal' | 'always'): HTMLElement => {
          const element = document.createElement('div');
          element.style.width = '10px';
          element.style.height = '10px';
          w.controller.addMarker({ at: { position, levelId }, element, rank });
          return element;
        };
        const hidden = make([lng, north + 0.000012], 'normal');
        const always = make([lng, north + 0.000012], 'always');
        // Level with the hidden one but beside the block, where nothing stands in front of it.
        const free = make([Math.min(...lngs) - 0.00006, north + 0.000012], 'normal');
        await w.ready();
        // A frame later MapLibre has rewritten the element's own opacity; the fade must survive that.
        await new Promise((resolve) => requestAnimationFrame(() => resolve(null)));
        const fade = (element: HTMLElement): string => getComputedStyle(element).filter;
        return { hidden: fade(hidden), always: fade(always), free: fade(free), ownOpacity: hidden.style.opacity };
      });
      expect(fades.hidden).toBe('opacity(0.4)');
      expect(fades.always).toBe('none');
      expect(fades.free).toBe('none');
      expect(fades.ownOpacity).not.toBe('0.4');
    });

    test('L6: the pulse ring runs for the default setting and has no running animation under reduced motion', async ({ page }) => {
      await page.emulateMedia({ reducedMotion: 'no-preference' });
      await openScene(page, 'G22', scheme);
      const running = await page.evaluate(() => document.querySelector('.wf-here-ring')?.getAnimations().length ?? -1);
      expect(running).toBe(1);
      const timing = await page.evaluate(() => {
        const effect = document.querySelector('.wf-here-ring')?.getAnimations()[0]?.effect?.getComputedTiming();
        return effect?.duration;
      });
      expect(timing).toBe(1800);

      await page.emulateMedia({ reducedMotion: 'reduce' });
      await openScene(page, 'G22', scheme);
      expect(await page.evaluate(() => document.querySelector('.wf-here-ring')?.getAnimations().length ?? -1)).toBe(0);
    });

    test('L6: the "you are here" marker has an accessible name and lies on the floor', async ({ page }) => {
      await openScene(page, 'G22', scheme);
      const here = await page.evaluate(() => {
        const element = document.querySelector<HTMLElement>('.wf-here');
        return { name: element?.getAttribute('aria-label'), role: element?.getAttribute('role'), transform: element?.style.transform ?? '' };
      });
      expect(here.name).toBe('You are here');
      expect(here.role).toBe('img');
      expect(here.transform).toContain('rotateX');
    });

    test('L7: text is never smaller than 12 px and follows the label scale', async ({ page }) => {
      await openScene(page, 'G21', scheme);
      const read = await page.evaluate(async () => {
        const w = window.__wayfind;
        if (!w) throw new Error('harness missing');
        const before = w.map.getLayoutProperty('wf-label-pinned', 'text-size') as unknown;
        w.controller.setLabelScale(2);
        await w.ready();
        return { before, after: w.map.getLayoutProperty('wf-label-pinned', 'text-size') as unknown };
      });
      const sizeAt = (expression: unknown, zoom: number): number => {
        const parsed = createPropertyExpression(expression, 'text-size', v8.layout_symbol['text-size'] as never);
        if (parsed.result !== 'success') throw new Error('the running text-size expression is invalid');
        return parsed.value.evaluate({ zoom }, { type: 'Point', properties: {}, id: 1 } as never) as number;
      };
      for (let zoom = 17; zoom <= 23; zoom += 0.5) expect(sizeAt(read.before, zoom)).toBeGreaterThanOrEqual(12);
      expect(sizeAt(read.after, 22)).toBeCloseTo(2 * sizeAt(read.before, 22), 1);
    });
  });
}

test('theme tokens: dark and light label colours differ', () => {
  expect(darkTheme.color.label.text).not.toBe(lightTheme.color.label.text);
});
