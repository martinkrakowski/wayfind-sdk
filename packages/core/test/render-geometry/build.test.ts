import { greenfieldCommons } from '@wayfind-sdk/fixtures';
import { describe, expect, it } from 'vitest';
import { parseVenue } from '../../src/venue.js';
import { buildRenderGeometry, withRenderGeometry } from '../../src/render-geometry/build.js';
import { RENDER_GEOMETRY_VERSION, readRenderGeometry, validateRenderGeometry } from '../../src/render-geometry/schema.js';

const venue = parseVenue(greenfieldCommons);
const section = buildRenderGeometry(venue);

const vertexCount = (g: { coordinates: unknown }): number => JSON.stringify(g.coordinates).split('],[').length;

describe('buildRenderGeometry', () => {
  it('covers every level and every space, with a roof for each block and none for flat spaces', () => {
    expect(section.levels.map((l) => l.levelId)).toEqual(venue.levels.map((l) => l.id));
    for (const level of section.levels) {
      const spaces = venue.spacesOnLevel(level.levelId);
      expect(level.units.map((u) => u.id)).toEqual(spaces.map((s) => s.id));
      for (const unit of level.units) {
        const category = venue.space(unit.id)?.category;
        const extruded = category === 'unit' || category === 'restroom' || category === 'other' || category === 'nonpublic';
        expect(unit.roof !== undefined).toBe(extruded);
      }
    }
  });

  it('validates against the schema and survives a JSON round trip', () => {
    expect(validateRenderGeometry(section)).toEqual([]);
    expect(validateRenderGeometry(JSON.parse(JSON.stringify(section)))).toEqual([]);
    expect(section.version).toBe(RENDER_GEOMETRY_VERSION);
  });

  it('never adds vertices', () => {
    for (const level of section.levels) {
      for (const unit of level.units) {
        const original = venue.space(unit.id);
        expect(vertexCount(unit.geometry)).toBeLessThanOrEqual(vertexCount(original?.geometry ?? unit.geometry));
      }
    }
  });

  it('is read back from a venue file that carries it, and ignored where it is malformed', () => {
    const file = withRenderGeometry(venue.source, section);
    expect(readRenderGeometry(file)).toBe(section);
    expect(readRenderGeometry(venue.source)).toBeUndefined();
    expect(readRenderGeometry({ renderGeometry: { ...section, version: 99 } })).toBeUndefined();
    expect(parseVenue(file).levels).toHaveLength(venue.levels.length);
  });

  it('reports what is wrong with a bad section', () => {
    expect(validateRenderGeometry(null)).toEqual(['render geometry must be an object']);
    const bad = { ...section, levels: [{ levelId: 'x', floor: { type: 'Point' }, units: [{ id: 1 }] }] };
    expect(validateRenderGeometry(bad)).toEqual(expect.arrayContaining([expect.stringContaining('floor'), expect.stringContaining('string id')]));
  });
});
