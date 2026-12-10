import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
// @ts-expect-error plain .mjs without declarations
import { ENTRIES, evaluate, measure } from '../check-size.mjs';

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
});
