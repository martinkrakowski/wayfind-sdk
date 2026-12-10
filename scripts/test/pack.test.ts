import { describe, expect, it } from 'vitest';
// @ts-expect-error plain .mjs without declarations
import { assertClean, buildManifest, missingFiles, PACKAGES, requiredFiles, sha256Of } from '../pack.mjs';

const listing = (name: string): string[] => requiredFiles(name);

describe('pack', () => {
  it('pack: manifest lists four packages with sha256 and the commit', () => {
    const packages = (PACKAGES as string[]).map((name) => ({
      name,
      file: `${name.replace('@', '').replace('/', '-')}-0.0.0.tgz`,
      sha256: sha256Of(Buffer.from(name)),
    }));
    const manifest = buildManifest({ commit: 'abc123', dirty: false, packages });
    expect(manifest.commit).toBe('abc123');
    expect(manifest.dirty).toBe(false);
    expect(manifest.packages).toHaveLength(4);
    for (const entry of manifest.packages) expect(entry.sha256).toMatch(/^[0-9a-f]{64}$/);
  });

  it('pack: refuses a dirty tree without --allow-dirty', () => {
    expect(() => assertClean({ dirty: true, allowDirty: false })).toThrow(/dirty/);
    expect(() => assertClean({ dirty: true, allowDirty: true })).not.toThrow();
    expect(() => assertClean({ dirty: false, allowDirty: false })).not.toThrow();
  });

  it('pack: every tarball contains dist/index.js, dist/index.d.ts and LICENSE', () => {
    for (const name of PACKAGES as string[]) {
      expect(missingFiles(name, listing(name))).toEqual([]);
      expect(missingFiles(name, ['dist/index.js'])).toEqual(expect.arrayContaining(['dist/index.d.ts', 'LICENSE']));
    }
  });

  it('pack: the fixtures tarball contains the Greenfield Commons venue json', () => {
    const venue = 'dist/greenfield-commons/venue.json';
    expect(requiredFiles('@wayfind-sdk/fixtures')).toContain(venue);
    expect(requiredFiles('@wayfind-sdk/core')).not.toContain(venue);
    expect(missingFiles('@wayfind-sdk/fixtures', ['dist/index.js', 'dist/index.d.ts', 'LICENSE'])).toEqual([venue]);
  });
});
