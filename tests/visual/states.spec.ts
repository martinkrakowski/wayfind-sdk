import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { isInteractionScene, SCENES } from '../../examples/mall/src/harness/scenes.js';
import { darkTheme, highContrastTheme, lightTheme } from '../../packages/maplibre/src/theme/index.js';
import type { WayfindTheme } from '../../packages/maplibre/src/theme/index.js';
import { columnPixels, contrast, deltaE, openScene, pixelAt, projectedCorners, rowPixels, runsOf } from './sample.js';
import type { Rgb, Run, Scheme } from './sample.js';

const IN_CONTAINER = process.env.WAYFIND_VISUAL_DOCKER === '1';
const THEMES: Record<Scheme, WayfindTheme> = { light: lightTheme, dark: darkTheme };
const SCHEMES: Scheme[] = ['light', 'dark'];
const UNIT = 'sw-unit';
const PIXELS_PER_METRE_AT_20_2 = 12.6;

// ---- Goldens: G09 hover, G10 selected, G11 keyboard focus, G25 high contrast. Only inside the pinned container. ----
test.describe('state goldens', () => {
  test.skip(!IN_CONTAINER, 'goldens run only in the pinned container');
  for (const scene of SCENES.filter((s) => isInteractionScene(s))) {
    // A scene with its own theme looks the same under either scheme, so it is captured once.
    const schemes: Scheme[] = scene.theme === undefined ? SCHEMES : ['light'];
    for (const scheme of schemes) {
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

async function moveCamera(page: Page, camera: { zoom: number; pitch: number; bearing: number; centreOn: string }): Promise<void> {
  await page.evaluate(async ({ centreOn, ...c }) => {
    const w = window.__wayfind;
    const space = w?.venue.space(centreOn);
    if (!w || !space) throw new Error('harness or space missing');
    w.map.jumpTo({ ...c, center: [space.center[0], space.center[1]] });
    await w.ready();
  }, camera);
}

/** Apply interaction state to a unit and wait until the map has drawn it. */
async function setState(page: Page, id: string, state: { hover?: boolean; selected?: boolean; focused?: boolean; disabled?: boolean }): Promise<void> {
  await page.evaluate(
    async ({ unit, wanted }) => {
      const w = window.__wayfind;
      if (!w) throw new Error('harness missing');
      if (wanted.hover !== undefined) w.controller.setSpaceState(unit, { hover: wanted.hover });
      if (wanted.selected !== undefined) w.controller.select(wanted.selected ? unit : null);
      if (wanted.focused !== undefined) w.controller.setFocusedUnit(wanted.focused ? unit : null);
      if (wanted.disabled !== undefined) w.controller.setDisabled(wanted.disabled ? [unit] : []);
      await w.ready();
    },
    { unit: id, wanted: state },
  );
}

/** The camera-facing wall and the roof above it, read up one screen column through the middle of the unit's near edge. */
async function faceRuns(page: Page, id: string): Promise<{ wall: Run; roof: Run }> {
  const corners = await projectedCorners(page, id);
  const [a, b] = [...corners].sort((p, q) => q[1] - p[1]);
  if (!a || !b) throw new Error('no corners');
  const x = Math.round((a[0] + b[0]) / 2);
  const baseY = Math.round((a[1] + b[1]) / 2);
  const [wall, roof] = runsOf(await columnPixels(page, x, baseY - 3, baseY - 120)).filter((r) => r.length >= 4);
  if (!wall || !roof) throw new Error('expected a wall run and a roof run');
  return { wall, roof };
}

async function roofPixel(page: Page, id: string): Promise<Rgb> {
  const [x, y] = await page.evaluate((unit) => {
    const w = window.__wayfind;
    const space = w?.venue.space(unit);
    if (!w || !space) throw new Error('harness or space missing');
    const p = w.map.project([space.center[0], space.center[1]]);
    return [p.x, p.y];
  }, id);
  return pixelAt(page, x ?? 0, y ?? 0);
}

for (const scheme of SCHEMES) {
  test.describe(`interaction numbers, ${scheme}`, () => {
    const theme = THEMES[scheme];

    test('C7: hover recolours the roof to its token and leaves the wall alone', async ({ page }) => {
      await openScene(page, 'G07', scheme);
      await moveCamera(page, { zoom: 20.2, pitch: 50, bearing: 0, centreOn: UNIT });
      const before = await faceRuns(page, UNIT);
      await setState(page, UNIT, { hover: true });
      const after = await faceRuns(page, UNIT);
      expect(deltaE(after.roof.color, theme.color.unit.hover)).toBeLessThanOrEqual(3);
      expect(deltaE(after.roof.color, before.roof.color)).toBeGreaterThan(5);
      expect(deltaE(after.wall.color, before.wall.color)).toBeLessThanOrEqual(1);
    });

    test('C7, A7: selection recolours roof and wall and lifts the block, so colour is not the only cue', async ({ page }) => {
      await openScene(page, 'G07', scheme);
      await moveCamera(page, { zoom: 20.2, pitch: 50, bearing: 0, centreOn: UNIT });
      const before = await faceRuns(page, UNIT);
      await setState(page, UNIT, { selected: true });
      const after = await faceRuns(page, UNIT);
      // Dark roofs are lifted more by the light than the constant roof compensation removes (see the P1 spike), so a dark selected
      // colour lands a few units off its token; the bound is looser than C3's 3.
      expect(deltaE(after.roof.color, theme.color.unit.selected)).toBeLessThanOrEqual(10);
      expect(deltaE(after.wall.color, before.wall.color)).toBeGreaterThan(5);
      const lift = await page.evaluate((id) => window.__wayfind?.map.getFeatureState({ source: 'wf-roofs', id }).lift, UNIT);
      expect(lift).toBeCloseTo(theme.interaction.liftM);
      // The wall is taller on screen by the lift, less a margin for the edge pixels.
      const expectedPx = theme.interaction.liftM * PIXELS_PER_METRE_AT_20_2 * Math.sin((50 * Math.PI) / 180);
      expect(after.wall.length - before.wall.length).toBeGreaterThanOrEqual(Math.floor(expectedPx) - 2);
    });

    test('C7: a disabled unit is drawn in the disabled colour', async ({ page }) => {
      await openScene(page, 'G07', scheme);
      await moveCamera(page, { zoom: 20.2, pitch: 0, bearing: 0, centreOn: UNIT });
      await setState(page, UNIT, { disabled: true });
      expect(deltaE(await roofPixel(page, UNIT), theme.color.unit.disabled)).toBeLessThanOrEqual(3);
    });

    test('A3: the focus ring is at least 3:1 against the roof inside it and what lies outside it', async ({ page }) => {
      await openScene(page, 'G07', scheme);
      await moveCamera(page, { zoom: 21, pitch: 0, bearing: 0, centreOn: UNIT });
      await setState(page, UNIT, { focused: true });
      // Read one row from the middle of the unit out past its left edge: roof, then the ring, then the floor or a neighbour.
      // The ring stands at roof height, so perspective draws it outside the footprint's ground outline; a scan finds it wherever it is.
      const [, y] = await page.evaluate(() => {
        const w = window.__wayfind;
        const space = w?.venue.space('sw-unit');
        if (!w || !space) throw new Error('harness or space missing');
        const p = w.map.project([space.center[0], space.center[1]]);
        return [p.x, p.y];
      });
      const [roof, ring, outside] = runsOf(await rowPixels(page, Math.round(y ?? 400), 640, 300), 6).filter((r) => r.length >= 4);
      if (!roof || !ring || !outside) throw new Error('expected roof, ring and outside runs');
      expect(ring.length).toBeGreaterThanOrEqual(8);
      expect(deltaE(ring.color, theme.color.unit.focusRing)).toBeLessThanOrEqual(15);
      expect(contrast(ring.color, roof.color)).toBeGreaterThanOrEqual(3);
      expect(contrast(ring.color, outside.color)).toBeGreaterThanOrEqual(3);
    });
  });
}

test('A8: the high-contrast scene uses the high-contrast theme, and its selected roof is 3:1 against the floor', async ({ page }) => {
  await openScene(page, 'G25', 'light');
  const name = await page.evaluate(() => window.__wayfind?.controller.getActiveTheme()?.name);
  expect(name).toBe(highContrastTheme.name);
  await moveCamera(page, { zoom: 20, pitch: 0, bearing: 0, centreOn: 'sp-oakmere-optical' });
  const roof = await roofPixel(page, 'sp-oakmere-optical');
  expect(contrast(roof, highContrastTheme.color.floor)).toBeGreaterThanOrEqual(3);
});

test('self-test: the suite notices a hover colour that did not change', async ({ page }) => {
  await openScene(page, 'G07', 'light');
  await moveCamera(page, { zoom: 20.2, pitch: 50, bearing: 0, centreOn: UNIT });
  const before = await faceRuns(page, UNIT);
  // No state applied: the roof still has its category colour, which is not the hover token.
  expect(deltaE(before.roof.color, lightTheme.color.unit.hover)).toBeGreaterThan(3);
});
