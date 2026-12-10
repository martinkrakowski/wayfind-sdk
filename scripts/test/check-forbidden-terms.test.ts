import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
// @ts-expect-error plain .mjs without declarations
import { makeDenylist, scanText } from '../check-forbidden-terms.mjs';

const denylist = makeDenylist('test-salt', ['zzexampleterm']);

describe('forbidden terms', () => {
  it('forbidden terms: finds a term inside a longer word, case-insensitively', () => {
    const text = 'first line\nsee the PreZzExampleTermSuffix here\nlast';
    expect(scanText(text, denylist)).toEqual([2]);
  });

  it('forbidden terms: clean text passes', () => {
    expect(scanText('nothing to see\nhere at all', denylist)).toEqual([]);
  });

  it('forbidden terms: empty denylist fails under CI=true', () => {
    const file = join(mkdtempSync(join(tmpdir(), 'wayfind-denylist-')), 'empty.json');
    writeFileSync(file, JSON.stringify({ salt: 'x', terms: [] }));
    const run = (ci: string) =>
      spawnSync('node', ['scripts/check-forbidden-terms.mjs'], {
        env: { ...process.env, CI: ci, WAYFIND_DENYLIST_FILE: file },
        encoding: 'utf8',
      });
    expect(run('true').status).toBe(1);
    const local = run('false');
    expect(local.status).toBe(0);
    expect(local.stderr).toContain('Warning');
  });
});
