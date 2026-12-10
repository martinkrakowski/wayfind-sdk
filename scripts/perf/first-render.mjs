#!/usr/bin/env node
// First render (quality bar B2): time from the harness creating the map to the first idle with the default floor
// drawn, with render geometry precomputed against derived at runtime. Usage:
//   npm run perf:first-render -- [--gl software|native] [--runs 10] [--cpu 1]
import { glRenderer, launch, openHarness, parseArgs, serveExample, summarise } from './lib.mjs';

const args = parseArgs(process.argv.slice(2));
const runs = Number(args.runs ?? 10);

const stop = await serveExample();
const { browser, page } = await launch(args.gl ?? 'software', Number(args.cpu ?? 1));
try {
  const result = { gl: args.gl ?? 'software', renderer: await glRenderer(page), runs, modes: {} };
  for (const [mode, query] of [['runtime', ''], ['precomputed', '&precomputed=1']]) {
    const times = [];
    for (let i = 0; i < runs; i++) {
      await openHarness(page, `scene=G02&theme=light${query}`);
      times.push(await page.evaluate(() => window.__wayfind.measureAttach()));
    }
    const sorted = times.toSorted((a, b) => a - b);
    result.modes[mode] = { medianMs: Math.round(sorted[Math.floor(sorted.length / 2)]), p90Ms: Math.round(sorted[Math.min(sorted.length - 1, Math.ceil(0.9 * sorted.length) - 1)]), ...summarise(times) };
  }
  console.log(JSON.stringify(result, null, 2));
} finally {
  await browser.close();
  stop();
}
