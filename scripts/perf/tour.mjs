#!/usr/bin/env node
// Frame-time tour (quality bar B1, section 3.4). Drives the harness through an orbit, a zoom sweep and a pan,
// recording the time between animation frames. Usage:
//   npm run perf:tour -- [--gl software|native] [--quality high|balanced|low|auto] [--cpu 1] [--frames 150] [--scenes G02,G21,G13] [--three]
// Absolute numbers on software GL say nothing about devices; compare scenes and tiers on the same machine.
import { glRenderer, launch, openHarness, parseArgs, serveExample, summarise } from './lib.mjs';

const args = parseArgs(process.argv.slice(2));
const gl = args.gl ?? 'software';
const quality = args.quality ?? 'high';
const frames = Number(args.frames ?? 150);
const three = args.three === true;
const scenes = String(args.scenes ?? 'G02,G21,G13').split(',');

/** Runs in the page: each frame moves the camera one step, then reports the interval since the last frame. */
function runSegments(count) {
  const { map } = window.__wayfind;
  const start = map.getCenter();
  const segments = {
    orbit: (i) => map.jumpTo({ bearing: i * 1.5, pitch: 55, zoom: 18.6, center: start }),
    zoom: (i) => map.jumpTo({ zoom: 17 + (i / count) * 4, pitch: 50, bearing: 20, center: start }),
    pan: (i) => map.jumpTo({ center: [start.lng + 0.00002 * Math.sin(i / 10), start.lat + 0.00002 * i / count], zoom: 19, pitch: 55, bearing: 30 }),
  };
  const run = (step) =>
    new Promise((resolve) => {
      const dts = [];
      let last = performance.now();
      let i = 0;
      const tick = () => {
        const now = performance.now();
        dts.push(now - last);
        last = now;
        if (i >= count) return resolve(dts.slice(5));
        step(i++);
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
  return Object.entries(segments).reduce((chain, [name, step]) => chain.then(async (all) => ({ ...all, [name]: await run(step) })), Promise.resolve({}));
}

const stop = await serveExample();
const { browser, page } = await launch(gl, Number(args.cpu ?? 1));
try {
  const result = { three, gl, renderer: await glRenderer(page), quality, cpuThrottle: Number(args.cpu ?? 1), scenes: {} };
  for (const scene of scenes) {
    await openHarness(page, `scene=${scene}&theme=light&quality=${quality}${three ? '&three=1' : ''}`);
    const segments = await page.evaluate(runSegments, frames);
    const all = Object.values(segments).flat();
    result.scenes[scene] = { all: summarise(all), ...Object.fromEntries(Object.entries(segments).map(([name, dts]) => [name, summarise(dts)])) };
  }
  console.log(JSON.stringify(result, null, 2));
} finally {
  await browser.close();
  stop();
}
