import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import type { VenueMapController } from '@wayfind-sdk/maplibre';
import '../visual/global.d.ts';

interface DemoWindow {
  __wayfindDemo?: { controller: VenueMapController & { map: { getCenter(): { lng: number; lat: number }; getZoom(): number } } };
}

/** Open the demo with its three-level venue and wait until the map has drawn and the controller is exposed. */
async function openDemo(page: Page): Promise<void> {
  await page.goto('/?venue=greenfield&expose=1&theme=light');
  await page.waitForFunction(() => (window as unknown as DemoWindow).__wayfindDemo !== undefined, null, { timeout: 60_000 });
  await page.evaluate(() => (window as unknown as DemoWindow).__wayfindDemo?.controller.ready);
}

/** Open the scene harness on a scene and wait until it reports ready. */
async function openHarness(page: Page, scene: string): Promise<void> {
  await page.goto(`/?harness=1&scene=${scene}&theme=light`);
  await page.waitForFunction(() => document.documentElement.dataset.wayfindReady === 'true', null, { timeout: 60_000 });
}

const liveText = (page: Page): Promise<string> => page.locator('.maplibregl-map output').first().innerText();

const view = (page: Page) =>
  page.evaluate(() => {
    const map = (window as unknown as DemoWindow).__wayfindDemo?.controller.map;
    const center = map?.getCenter();
    return { lng: center?.lng ?? 0, lat: center?.lat ?? 0, zoom: map?.getZoom() ?? 0 };
  });

/** Press Tab until `wanted` says the focused element is the one we are after. Fails after `limit` presses (a keyboard trap shows up here). */
async function tabTo(page: Page, wanted: () => boolean, limit = 300): Promise<void> {
  for (let i = 0; i < limit; i++) {
    await page.keyboard.press('Tab');
    if (await page.evaluate(wanted)) return;
  }
  throw new Error(`Tab did not reach the target in ${limit} presses`);
}

test.describe('map accessibility', () => {
  test('A1, A3: axe finds no violation on the demo with the map mounted', async ({ page }) => {
    await openDemo(page);
    const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
    expect(results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`)).toEqual([]);
  });

  test('A1: the map has a name, and every unit in view is a button in a labelled list', async ({ page }) => {
    await openDemo(page);
    await expect(page.locator('canvas.maplibregl-canvas')).toHaveAttribute('aria-label', /map$/);
    const list = page.getByRole('list', { name: 'Places on this floor' });
    expect(await list.getByRole('button').count()).toBeGreaterThan(5);
  });

  test('A2, A3, A4: keyboard only: focus the map, pan, zoom, pick a unit from the list, change floor, Escape, Tab out', async ({ page }) => {
    await openDemo(page);

    // Focus reaches the map, shows a ring of at least 3 px, and the arrows and plus move it.
    await tabTo(page, () => document.activeElement?.classList.contains('maplibregl-canvas') === true);
    const ring = await page.evaluate(() => {
      const style = getComputedStyle(document.activeElement as Element);
      return { style: style.outlineStyle, width: Number.parseFloat(style.outlineWidth) };
    });
    expect(ring.style).not.toBe('none');
    expect(ring.width).toBeGreaterThanOrEqual(3);
    const start = await view(page);
    await page.keyboard.press('ArrowRight');
    await expect.poll(async () => (await view(page)).lng).toBeGreaterThan(start.lng);
    await page.keyboard.press('Equal');
    await expect.poll(async () => (await view(page)).zoom).toBeGreaterThan(start.zoom);

    // Tab into the unit list; the list appears, the unit under focus is ringed on the map, Enter selects it.
    await tabTo(page, () => document.activeElement?.closest('ul[aria-label="Places on this floor"]') !== null);
    const focusedName = await page.evaluate(() => document.activeElement?.textContent ?? '');
    expect(await page.evaluate(() => (window as unknown as DemoWindow).__wayfindDemo?.controller.getFocusedUnit())).not.toBeNull();
    const box = await page.evaluate(() => document.activeElement?.getBoundingClientRect().width ?? 0);
    expect(box).toBeGreaterThan(20);
    await page.keyboard.press('Enter');
    await expect.poll(() => liveText(page)).toContain(`${focusedName} selected`);
    expect(await page.evaluate(() => (window as unknown as DemoWindow).__wayfindDemo?.controller.getSelected())).not.toBeNull();

    // Floor change by key is announced.
    const before = await page.evaluate(() => (window as unknown as DemoWindow).__wayfindDemo?.controller.getLevel());
    await page.keyboard.press('PageUp');
    await expect.poll(() => page.evaluate(() => (window as unknown as DemoWindow).__wayfindDemo?.controller.getLevel())).not.toBe(before);
    await expect.poll(() => liveText(page)).toMatch(/^Showing /);

    // Escape clears the selection and says so.
    await page.keyboard.press('Escape');
    await expect.poll(() => liveText(page)).toContain('Selection cleared');
    expect(await page.evaluate(() => (window as unknown as DemoWindow).__wayfindDemo?.controller.getSelected())).toBeNull();

    // No keyboard trap: Tab leaves the map.
    await tabTo(page, () => document.activeElement?.closest('.maplibregl-map') === null);
  });

  test('A4: the live region is a polite <output>, and the same message is spoken twice', async ({ page }) => {
    await openDemo(page);
    const region = page.locator('.maplibregl-map output');
    await expect(region).toHaveAttribute('aria-live', 'polite');
    await page.evaluate(() => (window as unknown as DemoWindow).__wayfindDemo?.controller.announce('Hello'));
    const first = await region.textContent();
    await page.evaluate(() => (window as unknown as DemoWindow).__wayfindDemo?.controller.announce('Hello'));
    expect(await region.textContent()).not.toBe(first);
  });

  test('A4: a route step is announced as "Step n of m"', async ({ page }) => {
    await openHarness(page, 'G13');
    await page.evaluate(async () => {
      const w = window.__wayfind;
      if (!w?.currentRoute) throw new Error('scene has no route');
      w.camera.setRoute(w.currentRoute);
      await w.camera.frameStep(1, { animate: false });
    });
    await expect.poll(() => liveText(page)).toMatch(/^Step 2 of \d+: /);
  });

  test('A5: every multi-touch gesture has a one-pointer button', async ({ page }) => {
    await openDemo(page);
    const group = page.getByRole('group', { name: 'Map controls' });
    const before = await view(page);
    await group.getByRole('button', { name: 'Zoom in' }).click();
    await expect.poll(async () => (await view(page)).zoom).toBeGreaterThan(before.zoom);
    for (const name of ['Zoom out', 'Rotate map', 'Tilt map', 'Show whole floor']) await expect(group.getByRole('button', { name })).toBeEnabled();
  });

  test('A6: interactive controls and markers are at least 24 by 24 CSS px', async ({ page }) => {
    await openDemo(page);
    const small = await page.evaluate(() => {
      const hits = [...document.querySelectorAll<HTMLElement>('.map-controls button, .wf-marker')]
        .map((el) => ({ el, rect: el.getBoundingClientRect() }))
        .filter(({ rect }) => rect.width > 0 && rect.height > 0);
      return hits.filter(({ rect }) => rect.width < 24 || rect.height < 24).map(({ el }) => el.className);
    });
    expect(small).toEqual([]);
    await openHarness(page, 'G22');
    // A marker with an action is a button and must be at least 24 px even when its content is smaller; the flat
    // "you are here" ring lies on the floor, so pitch squashes its box and it is not a control.
    await page.evaluate(() => {
      const w = window.__wayfind;
      if (!w) throw new Error('harness missing');
      const element = document.createElement('div');
      element.className = 'tiny-button-marker';
      element.style.cssText = 'width:4px;height:4px';
      w.controller.addMarker({ at: { position: w.map.getCenter().toArray() as [number, number], levelId: w.controller.getLevel() }, element, label: 'Open', onActivate: () => undefined, rank: 'always' });
    });
    const markers = await page.evaluate(() =>
      [...document.querySelectorAll<HTMLElement>('.wf-marker:not(.wf-here)')]
        .filter((el) => el.style.display !== 'none')
        .map((el) => ({ className: el.className, w: el.getBoundingClientRect().width, h: el.getBoundingClientRect().height })),
    );
    expect(markers.length).toBeGreaterThan(2);
    expect(markers.some((marker) => marker.className.includes('tiny-button-marker'))).toBe(true);
    for (const marker of markers) {
      expect(marker.w, marker.className).toBeGreaterThanOrEqual(24);
      expect(marker.h, marker.className).toBeGreaterThanOrEqual(24);
    }
  });

  test('A7: selection is not colour alone: the unit lifts and the wall changes as well as the roof', async ({ page }) => {
    await openDemo(page);
    const state = await page.evaluate(() => {
      const c = (window as unknown as DemoWindow).__wayfindDemo?.controller;
      const first = c?.getUnitsInView()[0]?.id;
      if (!c || !first) throw new Error('no unit');
      c.select(first);
      const map = c.map as unknown as { getFeatureState(t: { source: string; id: string }): Record<string, unknown>; getPaintProperty(l: string, p: string): unknown };
      return { feature: map.getFeatureState({ source: 'wf-roofs', id: first }), wall: JSON.stringify(map.getPaintProperty('wf-unit-wall', 'fill-extrusion-color')) };
    });
    expect(state.feature.selected).toBe(true);
    expect(state.wall).toContain('selected');
  });

  test('A8: prefers-contrast: more picks the high-contrast theme under the auto theme', async ({ page }) => {
    await page.emulateMedia({ contrast: 'more' });
    await page.goto('/?venue=greenfield&expose=1');
    await page.waitForFunction(() => (window as unknown as DemoWindow).__wayfindDemo !== undefined, null, { timeout: 60_000 });
    const name = await page.evaluate(() => (window as unknown as DemoWindow).__wayfindDemo?.controller.getActiveTheme()?.name);
    expect(name).toBe('wayfind-high-contrast');
  });

  test('A8: forced colours keep markers visible: their borders survive', async ({ page }) => {
    await page.emulateMedia({ forcedColors: 'active' });
    await openHarness(page, 'G22');
    const border = await page.evaluate(() => {
      const dot = document.querySelector('.wf-here-dot');
      return dot ? getComputedStyle(dot).borderTopColor : null;
    });
    expect(border).not.toBeNull();
    expect(border).not.toBe('rgba(0, 0, 0, 0)');
  });
});
