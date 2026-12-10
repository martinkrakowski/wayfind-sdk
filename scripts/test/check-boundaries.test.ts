import { describe, expect, it } from 'vitest';
// @ts-expect-error plain .mjs without declarations
import { checkSource } from '../check-boundaries.mjs';

describe('boundaries', () => {
  it('boundaries: flags a maplibre-gl import in core', () => {
    const violations: string[] = checkSource('core', 'packages/core/src/x.ts', "import maplibregl from 'maplibre-gl';\n");
    expect(violations).toHaveLength(1);
    expect(violations[0]).toContain('maplibre-gl');
  });

  it('boundaries: allows relative imports and geojson types in core', () => {
    const text = "import type { Point } from 'geojson';\nexport * from './geo.js';\n";
    expect(checkSource('core', 'packages/core/src/x.ts', text)).toEqual([]);
    expect(checkSource('core', 'packages/core/src/x.ts', "import { Point } from 'geojson';\n")).toHaveLength(1);
  });

  it('boundaries: maplibre may import maplibre-gl only as a type', () => {
    expect(checkSource('maplibre', 'p.ts', "import type { Map } from 'maplibre-gl';\n")).toEqual([]);
    expect(checkSource('maplibre', 'p.ts', "import { type Map } from 'maplibre-gl';\n")).toEqual([]);
    expect(checkSource('maplibre', 'p.ts', "import { Map } from 'maplibre-gl';\n")).toHaveLength(1);
  });

  it('boundaries: fixtures, cli and adapter-indrz may not import maplibre-gl or react', () => {
    for (const pkg of ['fixtures', 'cli', 'adapter-indrz']) {
      expect(checkSource(pkg, 'p.ts', "import { x } from 'react';\n")).toHaveLength(1);
      expect(checkSource(pkg, 'p.ts', "export { y } from 'maplibre-gl';\n")).toHaveLength(1);
      expect(checkSource(pkg, 'p.ts', "import { z } from '@wayfind-sdk/core';\n")).toEqual([]);
    }
  });
});
