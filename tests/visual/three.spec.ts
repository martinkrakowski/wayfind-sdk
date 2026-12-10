import { expect, test } from '@playwright/test';

const IN_CONTAINER = process.env.WAYFIND_VISUAL_DOCKER === '1';
const SCENES = ['G13', 'G15'];

// P9: the optional three.js layer, opened with ?three=1. Goldens exist only inside the pinned container, like every other golden.
test.describe('three.js layer', () => {
  test.skip(!IN_CONTAINER, 'goldens are compared only inside the pinned container (npm run test:visual:docker)');

  for (const scene of SCENES) {
    test(`${scene} route tube, depth shared with the blocks`, async ({ page }) => {
      const errors: string[] = [];
      page.on('pageerror', (error) => errors.push(error.message));
      await page.goto(`/?harness=1&scene=${scene}&theme=light&dpr=1&three=1`);
      await page.waitForFunction(() => document.documentElement.dataset.wayfindReady === 'true', null, { timeout: 60_000 });
      expect(await page.evaluate(() => window.__wayfind?.map.getLayer('wf-three') !== undefined)).toBe(true);
      await expect(page).toHaveScreenshot(`${scene}-three-light.png`);
      expect(errors).toEqual([]);
    });
  }
});
