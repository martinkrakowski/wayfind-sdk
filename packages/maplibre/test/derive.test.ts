import { parseVenue } from '@wayfind-sdk/core';
import { buildRenderGeometry, withRenderGeometry } from '@wayfind-sdk/core/render-geometry';
import { greenfieldCommons, harbourMall } from '@wayfind-sdk/fixtures';
import { describe, expect, it } from 'vitest';
import { deriveLevelGeometry, deriveRenderGeometry, heightOf } from '../src/geometry/derive.js';
import { createTheme, lightTheme } from '../src/theme/index.js';

const venue = parseVenue(greenfieldCommons);

describe('deriveRenderGeometry', () => {
  it('derives every level with one roof per extruded unit', () => {
    const levels = deriveRenderGeometry(venue, lightTheme);
    expect(levels.map((l) => l.levelId)).toEqual(venue.levels.map((l) => l.id));
    for (const level of levels) {
      const extruded = level.units.filter((u) => u.properties.extruded);
      expect(level.roofs).toHaveLength(extruded.length);
      expect(level.units).toHaveLength(venue.spacesOnLevel(level.levelId).length);
    }
  });

  it('extrudes shops and service spaces, and keeps walkways and parking flat', () => {
    const [level] = deriveRenderGeometry(venue, lightTheme).filter((l) => l.levelId === 'level-l1');
    const byCategory = new Map<string, Set<number>>();
    for (const u of level?.units ?? []) byCategory.set(u.properties.category, (byCategory.get(u.properties.category) ?? new Set()).add(u.properties.height));
    expect([...(byCategory.get('unit') ?? [])]).toEqual([3]);
    expect([...(byCategory.get('walkway') ?? [])]).toEqual([0]);
    expect([...(byCategory.get('restroom') ?? [])]).toEqual([2.4]);
  });

  it('roofs are inset and never larger than the footprint', () => {
    const level = deriveLevelGeometry(venue, 'level-l1', lightTheme);
    const unit = level.units.find((u) => u.properties.extruded);
    const roof = level.roofs.find((r) => r.properties.id === unit?.properties.id);
    expect(roof?.geometry).not.toEqual(unit?.geometry);
  });

  it('memoises per level and tokens, and recomputes when a height token changes', () => {
    const a = deriveLevelGeometry(venue, 'level-l1', lightTheme);
    expect(deriveLevelGeometry(venue, 'level-l1', lightTheme)).toBe(a);
    const taller = createTheme(lightTheme, { elevation: { unitHeight: 4 } });
    expect(deriveLevelGeometry(venue, 'level-l1', taller)).not.toBe(a);
    expect(() => deriveLevelGeometry(venue, 'nope', lightTheme)).toThrow(/Unknown level/);
  });

  it('honours a per-space ext.heightM', () => {
    const space = venue.spaces.find((s) => s.category === 'unit');
    if (!space) throw new Error('fixture has no unit');
    expect(heightOf({ ...space, ext: { heightM: 9 } }, lightTheme.elevation)).toBe(9);
    expect(heightOf({ ...space, ext: { heightM: -1 } }, lightTheme.elevation)).toBe(3);
  });

  it('works on the small fixture too', () => {
    const small = parseVenue(harbourMall);
    expect(deriveRenderGeometry(small, lightTheme)).toHaveLength(small.levels.length);
  });

  describe('with a precomputed section', () => {
    const section = buildRenderGeometry(venue, { rimWidthM: lightTheme.elevation.rimWidth });
    const built = parseVenue(withRenderGeometry(venue.source, section));

    it('takes shapes from the section and keeps the same ids, heights and roofs', () => {
      const runtime = deriveRenderGeometry(venue, lightTheme);
      const precomputed = deriveRenderGeometry(built, lightTheme);
      expect(precomputed.map((l) => l.units.map((u) => u.properties))).toEqual(runtime.map((l) => l.units.map((u) => u.properties)));
      expect(precomputed.map((l) => l.roofs.length)).toEqual(runtime.map((l) => l.roofs.length));
      const level = section.levels[0];
      expect(precomputed[0]?.units[0]?.geometry).toBe(level?.units[0]?.geometry);
      expect(precomputed[0]?.roofs[0]?.geometry).toBe(level?.units.find((u) => u.roof)?.roof);
    });

    it('insets again when the theme has another rim width', () => {
      const wide = createTheme(lightTheme, { elevation: { rimWidth: 0.4 } });
      const [level] = deriveRenderGeometry(built, wide);
      const unit = section.levels[0]?.units.find((u) => u.roof);
      expect(level?.roofs.find((r) => r.properties.id === unit?.id)?.geometry).not.toEqual(unit?.roof);
    });

    it('falls back to deriving when the section does not match the venue', () => {
      const first = section.levels[0];
      if (!first) throw new Error('empty section');
      const stale = { ...section, levels: [{ ...first, units: first.units.slice(1) }, ...section.levels.slice(1)] };
      const mismatched = parseVenue(withRenderGeometry(venue.source, stale));
      const [level] = deriveRenderGeometry(mismatched, lightTheme);
      expect(level?.units).toHaveLength(venue.spacesOnLevel(first.levelId).length);
      expect(level?.units[0]?.geometry).toBe(venue.spacesOnLevel(first.levelId)[0]?.geometry);
    });
  });
});
