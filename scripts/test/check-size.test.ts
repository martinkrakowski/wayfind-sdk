import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
// @ts-expect-error plain .mjs without declarations
import { ENTRIES, evaluate, inputsOf, measure, threeLeaks } from '../check-size.mjs';

describe('size', () => {
  it('size: measure returns a positive byte count for core', async () => {
    const bytes: number = await measure(ENTRIES.core.entry, ENTRIES.core.externals);
    expect(bytes).toBeGreaterThan(0);
  });

  it('size: an over-budget entry fails the check', async () => {
    const entry = fileURLToPath(new URL('../../packages/core/src/index.ts', import.meta.url));
    const bytes: number = await measure(entry, []);
    const tight = evaluate({ core: bytes }, { core: { maxGzipBytes: bytes - 1 } });
    expect(tight.failed).toEqual(['core']);
    const roomy = evaluate({ core: bytes }, { core: { maxGzipBytes: bytes } });
    expect(roomy.failed).toEqual([]);
  });

  it('size: no default entry bundles or imports the three.js layer', async () => {
    expect(await threeLeaks()).toEqual([]);
  });

  it('size: the leak check catches an entry that pulls in the three.js layer', async () => {
    const leaks: string[] = await threeLeaks({ bad: { entry: ENTRIES['maplibre/three'].entry, externals: ENTRIES['maplibre/three'].externals } });
    expect(leaks.length).toBeGreaterThan(0);
    const { files } = await inputsOf(ENTRIES.maplibre.entry, ENTRIES.maplibre.externals);
    expect(files.some((f: string) => f.includes('/src/three/'))).toBe(false);
  });
});
