#!/usr/bin/env node
// Real-browser check of the optional three.js layer (P9). Opens a route scene with ?three=1 and asserts: the layer renders,
// blocks hide the tube (depth is shared), progress moves, and the console stays clean. Writes screenshots to docs/perf/.
// Usage: npm run perf:three -- [--gl software|native] [--scene G15] [--out docs/perf]
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { glRenderer, launch, openHarness, parseArgs, serveExample } from './lib.mjs';

const args = parseArgs(process.argv.slice(2));
const out = String(args.out ?? 'docs/perf');
const scene = String(args.scene ?? 'G15');
mkdirSync(out, { recursive: true });

const stop = await serveExample();
const { browser, page } = await launch(String(args.gl ?? 'software'));
const errors = [];
page.on('console', (m) => m.type() === 'error' && !m.text().startsWith('Failed to load resource') && errors.push(m.text()));
page.on('response', (r) => r.status() >= 400 && errors.push(`${r.status()} ${r.url()}`));
page.on('pageerror', (e) => errors.push(String(e)));
const fail = (message) => {
  throw new Error(`three-check: ${message}`);
};
try {
  const renderer = await glRenderer(page);
  await openHarness(page, `scene=${scene}&theme=light&three=1`);
  const layerPresent = await page.evaluate(() => Boolean(window.__wayfind.map.getLayer('wf-three')));
  if (!layerPresent) fail('the wf-three layer is not on the map');
  const nativeHidden = await page.evaluate(() => window.__wayfind.map.getLayoutProperty('wf-route-line', 'visibility'));
  if (nativeHidden !== 'none') fail(`the native route is ${nativeHidden}, expected none`);
  if (!(await page.evaluate(() => window.__wayfind.three !== null))) fail('the harness did not enable three');

  await page.screenshot({ path: join(out, `p9-three-${scene}-progress0.png`) });
  const before = await page.screenshot();
  await page.evaluate(() => window.__wayfind.three.setProgress(0.6));
  await page.evaluate(() => window.__wayfind.ready());
  await page.screenshot({ path: join(out, `p9-three-${scene}-progress60.png`) });
  const after = await page.screenshot();
  if (before.equals(after)) fail('moving progress changed no pixel');

  // Depth: the tube is drawn at every vertex, but where a block stands between the camera and the line (the middle of this
  // route) the pixel on the line between two vertices must be the block's, not the tube's.
  // Count canvas pixels that are exactly a route colour, and look at the pixel where the route passes behind the block.
  const found = await page.evaluate(() => {
    const { map, currentRoute, sample, routeColours } = window.__wayfind;
    const rgb = (hex) => [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16));
    const canvas = map.getCanvas();
    const copy = document.createElement('canvas');
    copy.width = canvas.width;
    copy.height = canvas.height;
    const ctx = copy.getContext('2d');
    ctx.drawImage(canvas, 0, 0);
    const data = ctx.getImageData(0, 0, copy.width, copy.height).data;
    const count = (target) => {
      let n = 0;
      for (let i = 0; i < data.length; i += 4) n += Math.abs(data[i] - target[0]) + Math.abs(data[i + 1] - target[1]) + Math.abs(data[i + 2] - target[2]) < 12 ? 1 : 0;
      return n;
    };
    const pts = currentRoute.legs.flatMap((leg) => leg.segments.flatMap((s) => s.coordinates)).map(([a, b]) => map.project([a, b]));
    const n = pts.length;
    const mid = sample((pts[1].x + pts[n - 2].x) / 2, (pts[1].y + pts[n - 2].y) / 2);
    return { remaining: count(rgb(routeColours.remaining ?? routeColours.line)), walked: count(rgb(routeColours.walked)), mid, midIsRoute: [routeColours.line, routeColours.walked].some((hex) => Math.abs(rgb(hex)[0] - mid[0]) + Math.abs(rgb(hex)[1] - mid[1]) + Math.abs(rgb(hex)[2] - mid[2]) < 12) };
  });
  if (found.remaining < 100 || found.walked < 100) fail(`the tube pixels are missing: ${JSON.stringify(found)}`);
  if (found.midIsRoute) fail(`the tube shows through the block: ${JSON.stringify(found)}`);
  console.log(JSON.stringify({ renderer, scene, tubePixels: { remaining: found.remaining, walked: found.walked }, pixelBehindBlock: found.mid, tubeHiddenByBlock: true, errors }, null, 2));
  if (errors.length > 0) fail(`console errors: ${errors.join(' | ')}`);
} finally {
  await browser.close();
  stop();
}
