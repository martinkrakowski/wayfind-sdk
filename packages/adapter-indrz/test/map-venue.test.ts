import { AdapterError, distanceM, parseVenue, validateVenue } from '@wayfind-sdk/core';
import type { VenueCollection } from '@wayfind-sdk/core';
import { describe, expect, it } from 'vitest';
import { floorIdsOf, mapVenue, selectBuilding } from '../src/map-venue.js';
import { BASE_URL, fixtureJson } from './fake-fetch.js';

const options = { baseUrl: BASE_URL };

function input(overrides: Partial<{ buildings: unknown; floors: unknown; spaces: unknown[]; pois: unknown }> = {}) {
  return {
    buildings: fixtureJson('buildings.json'),
    floors: fixtureJson('floors.json'),
    spaces: [fixtureJson('spaces-floor-1.json'), fixtureJson('spaces-floor-2.json')],
    pois: fixtureJson('poi.json'),
    ...overrides,
  };
}

const propsOf = <T>(feature: VenueCollection['features'][number] | undefined): T =>
  (feature?.properties ?? {}) as unknown as T;
const ringOf = (feature: VenueCollection['features'][number] | undefined): number[][] =>
  ((feature?.geometry ?? { coordinates: [] }) as unknown as { coordinates: number[][][] }).coordinates[0] ?? [];

const featuresOf = (collection: VenueCollection, kind: string) =>
  collection.features.filter((f) => f.properties.kind === kind);

describe('map-venue', () => {
  it('levels are ordered by floor number with ordinal 0 nearest zero', () => {
    const levels = featuresOf(mapVenue(input(), options), 'level');
    expect(levels.map((l) => [l.properties.id, propsOf<{ ordinal: number }>(l).ordinal])).toEqual([
      ['level:1', 0],
      ['level:2', 1],
    ]);
    const basement = [
      { id: 1, floor_num: -2, short_name: 'B2', fk_building: 1 },
      { id: 2, floor_num: -1, short_name: 'B1', fk_building: 1 },
      { id: 3, floor_num: 1, short_name: 'L1', fk_building: 1 },
    ];
    const square = { type: 'Polygon', coordinates: [[[0, 0], [10, 0], [10, 10], [0, 10], [0, 0]]] };
    const withGeometry = basement.map((f) => ({ ...f, geom: square }));
    const mapped = mapVenue(input({ floors: withGeometry, spaces: [[], [], []], pois: [] }), options);
    const ordinals = featuresOf(mapped, 'level').map((l) => propsOf<{ ordinal: number }>(l).ordinal);
    expect(ordinals).toEqual([-1, 0, 1]);
  });

  it('level geometry is the floor outline, else the rectangle around its spaces', () => {
    const mapped = mapVenue(input(), options);
    const [level1, level2] = featuresOf(mapped, 'level');
    // Floor 1 has an outline: it covers the whole mall, west edge at -30.
    expect(ringOf(level1)[0]?.[0]).toBeCloseTo(-30, 6);
    // Floor 2 has none: its rectangle is the union of its two spaces.
    const ring = ringOf(level2);
    expect(ring).toHaveLength(5);
    expect(Math.min(...ring.map((p) => p[0] as number))).toBeCloseTo(-29.9997456, 5);
  });

  it('spaces are reprojected and named from short_name, long_name, then room_code', () => {
    const spaces = featuresOf(mapVenue(input(), options), 'space');
    const nameOf = (id: string) => propsOf<{ name?: string }>(spaces.find((s) => s.properties.id === id)).name;
    expect(nameOf('space:101')).toBe('Concourse');
    expect(nameOf('space:102')).toBe('North Shop One');
    expect(nameOf('space:103')).toBe('L1-N2');
    expect(nameOf('space:104')).toBeUndefined();
    const first = spaces.find((s) => s.properties.id === 'space:101');
    const corner = ringOf(first)[0] ?? [];
    expect(corner[0]).toBeCloseTo(-30, 5);
    expect(corner[1]).toBeCloseTo(45.0002248, 5);
    expect(propsOf<{ category: string }>(first).category).toBe('other');
    expect(propsOf<{ ext: { indrz: { room_code: string } } }>(first).ext.indrz.room_code).toBe('L1-C');
  });

  it('pois carry localised names and categories', () => {
    const pois = featuresOf(mapVenue(input(), options), 'poi');
    // Floor 9 is not in the venue, so POI 504 is dropped.
    expect(pois.map((p) => p.properties.id)).toEqual(['poi:501', 'poi:502', 'poi:503']);
    const props = (id: string) =>
      propsOf<{ name: unknown; categories: string[]; spaceId?: string }>(pois.find((p) => p.properties.id === id));
    expect(props('poi:501').name).toEqual({ en: 'Information Desk', de: 'Auskunft', und: 'Information' });
    expect(props('poi:501').categories).toEqual(['Information']);
    expect(props('poi:502').name).toBe('Cash machine');
    expect(props('poi:502').categories).toEqual(['Cash']);
    expect(props('poi:502').spaceId).toBe('space:102');
    expect(props('poi:503').categories).toEqual(['Shop']);
  });

  it('output passes validateVenue with zero errors', () => {
    const collection = mapVenue(input(), { ...options, venueId: 'harbour-indrz', walkingSpeedMps: 1.3 });
    const report = validateVenue(collection);
    expect(report.issues.filter((i) => i.severity === 'error')).toEqual([]);
    expect(report.ok).toBe(true);
    const venue = parseVenue(collection);
    expect(venue.meta.id).toBe('harbour-indrz');
    expect(venue.walkingSpeedMps).toBe(1.3);
    expect(venue.levels).toHaveLength(2);
    expect(venue.spaces).toHaveLength(7);
    expect(venue.pois).toHaveLength(3);
    const point = venue.pointOf('space:101');
    expect(point?.levelId).toBe('level:1');
    expect(distanceM(point?.position ?? [0, 0], [-29.99924, 45.00027])).toBeLessThan(20);
  });

  it('several buildings without buildingId throws naming the ids', () => {
    const buildings = [{ id: 1, name: 'North' }, { id: 7, name: 'South' }];
    const thrown = (() => {
      try {
        mapVenue(input({ buildings }), options);
      } catch (error) {
        return error;
      }
      return undefined;
    })();
    expect(thrown).toBeInstanceOf(AdapterError);
    expect((thrown as AdapterError).code).toBe('bad-response');
    expect((thrown as AdapterError).message).toContain('1, 7');
    expect(selectBuilding(buildings, { buildingId: 7 }).id).toBe('7');
    expect(() => selectBuilding(buildings, { buildingId: 9 })).toThrow(/available building ids: 1, 7/);
    expect(() => selectBuilding([], {})).toThrow(AdapterError);
  });

  it('keeps spaces and floors of the chosen building only and tolerates bad records', () => {
    const floors = [
      ...(fixtureJson('floors.json') as object[]),
      { id: 99, floor_num: 5, short_name: 'X', fk_building: 2 },
      { id: 'x', floor_num: 'y' },
    ];
    expect(floorIdsOf(floors, '1')).toEqual(['11', '12']);
    const spaces = [
      [{ id: 1, floor_num: 1, geometry: { type: 'Polygon', coordinates: [] } }, 'junk', { id: 'nan' }],
      [],
    ];
    const mapped = mapVenue(input({ floors, spaces, pois: {} }), options);
    expect(featuresOf(mapped, 'space')).toHaveLength(0);
    // Floor 1 still has its outline; floor 2 has neither outline nor spaces and is dropped.
    expect(featuresOf(mapped, 'level').map((l) => l.properties.id)).toEqual(['level:1']);
  });

  it('accepts WGS84 geometry and keeps ids unique across floor responses', () => {
    const square = { type: 'Polygon', coordinates: [[[-30, 45], [-29.999, 45], [-29.999, 45.001], [-30, 45.001]]] };
    const one = { id: 5, floor_num: 1, short_name: 'S', geometry: square };
    const mapped = mapVenue(
      input({ floors: [{ id: 1, floor_num: 1 }], spaces: [[one], [one]], pois: [] }),
      options,
    );
    expect(featuresOf(mapped, 'space')).toHaveLength(1);
    expect(featuresOf(mapped, 'level')).toHaveLength(1);
    expect(validateVenue(mapped).ok).toBe(true);
  });
});
