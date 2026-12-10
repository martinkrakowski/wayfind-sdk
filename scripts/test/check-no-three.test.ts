import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
// @ts-expect-error plain .mjs without declarations
import { threeImports } from '../check-no-three.mjs';
// @ts-expect-error plain .mjs without declarations
import { ENTRIES } from '../check-size.mjs';

describe('no three in the default entries', () => {
  it('the core and maplibre entries import nothing from three', async () => {
    for (const name of ['core', 'maplibre']) {
      const found: string[] = await threeImports(ENTRIES[name].entry, ENTRIES[name].externals);
      expect(found, name).toEqual([]);
    }
  });

  it('an entry that imports three, or a subpath of it, is reported', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'wayfind-three-'));
    try {
      const entry = join(dir, 'entry.ts');
      writeFileSync(entry, "import 'three';\nimport 'three/examples/jsm/controls/OrbitControls.js';\nexport const x = 1;\n");
      const found: string[] = await threeImports(entry);
      expect(found.sort((a, b) => a.localeCompare(b))).toEqual(['three', 'three/examples/jsm/controls/OrbitControls.js']);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
