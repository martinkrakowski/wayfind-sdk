import { describe, expect, it } from 'vitest';
import { parseVenue, validateVenue, VenueValidationError, type VenueCollection } from '@wayfind-sdk/core';

// W3 may not have landed yet; the fixture test below is skipped while the export is absent.
const fixtures = (await import('@wayfind-sdk/fixtures')) as Record<string, unknown>;
const harbourMall = fixtures.harbourMall;

const O = [-30, 45];
const at = (x: number, y: number): number[] => [O[0]! + x / 78626, O[1]! + y / 111195];
const rect = (x0: number, y0: number, x1: number, y1: number): number[][] =>
  [at(x0, y0), at(x1, y0), at(x1, y1), at(x0, y1), at(x0, y0)];

function level(id: string, ordinal: number): unknown {
  return {
    type: 'Feature',
    geometry: { type: 'Polygon', coordinates: [rect(0, 0, 100, 60)] },
    properties: { kind: 'level', id, ordinal, name: id, shortName: id },
  };
}
const space = (id: string, levelId: string, x0: number, category = 'unit'): unknown => ({
  type: 'Feature',
  geometry: { type: 'Polygon', coordinates: [rect(x0, 0, x0 + 20, 20)] },
  properties: { kind: 'space', id, levelId, category },
});
const node = (id: string, levelId: string, x: number, extra: object = {}): unknown => ({
  type: 'Feature',
  geometry: { type: 'Point', coordinates: at(x, 10) },
  properties: { kind: 'node', id, levelId, ...extra },
});

function build(features: unknown[], meta: object = {}): VenueCollection {
  return {
    type: 'FeatureCollection',
    wayfind: { schema: 1, id: 'test', name: 'Test', ...meta },
    features,
  } as unknown as VenueCollection;
}

function twoLevels(): VenueCollection {
  return build([
    level('l2', 1),
    level('l1', 0),
    space('s1', 'l1', 0),
    space('s2', 'l2', 0),
    node('n2', 'l2', 10, { spaceId: 's2' }),
    node('n1', 'l1', 10, { spaceId: 's1' }),
    node('n3', 'l1', 30),
    { type: 'Feature', geometry: null, properties: { kind: 'connector', id: 'c1', type: 'elevator', nodeIds: ['n2', 'n1'] } },
    { type: 'Feature', geometry: null, properties: { kind: 'occupant', id: 'o1', name: 'Shop', categories: ['shop'], spaceIds: ['s1', 's2'] } },
    {
      type: 'Feature',
      geometry: { type: 'LineString', coordinates: [at(10, 10), at(30, 10)] },
      properties: { kind: 'edge', id: 'e1', from: 'n1', to: 'n3' },
    },
  ]);
}

describe('venue', () => {
  it('venue: parseVenue applies defaults and sorts levels', () => {
    const input = twoLevels();
    const venue = parseVenue(input);
    expect(venue.source).toBe(input);
    expect(venue.levels.map((l) => l.id)).toEqual(['l1', 'l2']);
    expect(venue.walkingSpeedMps).toBe(1.2);
    expect(venue.defaultLevelId).toBe('l1');
    const connector = venue.connectors[0]!;
    expect(connector.nodeIds).toEqual(['n1', 'n2']);
    expect(connector).toMatchObject({ direction: 'both', accessible: true, costS: 30 });
    const edge = venue.edges[0]!;
    expect(edge).toMatchObject({ accessible: true, oneway: false, costFactor: 1 });
    expect(edge.lengthM).toBeGreaterThan(19);
    expect(edge.lengthM).toBeLessThan(21);
    expect(venue.spaces[0]!.center[0]).toBeCloseTo(O[0]! + 10 / 78626, 7);
    expect(venue.bounds('l1')[0]).toBeCloseTo(O[0]!, 9);
    expect(venue.bounds()).toEqual(venue.bounds('l1'));
    expect(venue.spacesOnLevel('l2').map((s) => s.id)).toEqual(['s2']);
    expect(venue.spacesOnLevel('nope')).toEqual([]);
    expect(venue.level('l2')?.ordinal).toBe(1);
    expect(venue.space('l2')).toBeUndefined();
    expect(venue.get('c1')?.kind).toBe('connector');
  });

  it('venue: parseVenue honours explicit meta and defaults the lowest level when none is ground', () => {
    const v = parseVenue(build([level('a', 2), level('b', 1)], { walkingSpeedMps: 1.5 }));
    expect(v.defaultLevelId).toBe('b');
    expect(v.walkingSpeedMps).toBe(1.5);
    expect(parseVenue(build([level('a', 2), level('b', 1)], { defaultLevelId: 'a' })).defaultLevelId).toBe('a');
    const stairs = parseVenue(
      build([
        level('a', 0), level('b', 1), node('n1', 'a', 1), node('n2', 'b', 1),
        { type: 'Feature', geometry: null, properties: { kind: 'connector', id: 'c', type: 'stairs', nodeIds: ['n1', 'n2'], costS: 5 } },
      ]),
    ).connectors[0]!;
    expect(stairs).toMatchObject({ accessible: false, costS: 5 });
  });

  it('venue: parseVenue throws VenueValidationError carrying issues', () => {
    const bad = build([level('l1', 0), space('s1', 'missing', 0)]);
    let caught: unknown;
    try {
      parseVenue(bad);
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(VenueValidationError);
    expect(caught).toBeInstanceOf(Error);
    const err = caught as VenueValidationError;
    expect(err.issues.some((i) => i.code === 'dangling-reference')).toBe(true);
    expect(err.message).toContain('missing');
    expect(() => parseVenue(null)).toThrow(VenueValidationError);
  });

  it('venue: parseVenue does not mutate its input', () => {
    const input = twoLevels();
    const before = JSON.stringify(input);
    parseVenue(input);
    expect(JSON.stringify(input)).toBe(before);
  });

  it('venue: occupantsOfSpace and pointOf resolve', () => {
    const venue = parseVenue(twoLevels());
    expect(venue.occupantsOfSpace('s1').map((o) => o.id)).toEqual(['o1']);
    expect(venue.occupantsOfSpace('s2').map((o) => o.id)).toEqual(['o1']);
    expect(venue.occupantsOfSpace('nope')).toEqual([]);
    expect(venue.pointOf('s1')).toEqual({ position: venue.space('s1')!.center, levelId: 'l1' });
    expect(venue.pointOf('n2')?.levelId).toBe('l2');
    expect(venue.pointOf('o1')).toEqual(venue.pointOf('s1'));
    expect(venue.pointOf('c1')?.levelId).toBe('l1');
    expect(venue.pointOf('e1')).toEqual(venue.pointOf('n1'));
    expect(venue.pointOf('l2')?.levelId).toBe('l2');
    expect(venue.pointOf('nope')).toBeUndefined();
  });

  it('venue: pois parse and resolve through pointOf', () => {
    const venue = parseVenue(
      build([
        level('l1', 0),
        space('s1', 'l1', 0),
        {
          type: 'Feature',
          geometry: { type: 'Point', coordinates: at(5, 5) },
          properties: { kind: 'poi', id: 'p1', levelId: 'l1', name: { en: 'Info', de: 'Auskunft' }, categories: ['info'], spaceId: 's1' },
        },
        {
          type: 'Feature',
          geometry: { type: 'Point', coordinates: at(50, 5) },
          properties: { kind: 'poi', id: 'p2', levelId: 'l1', name: 'Bench', categories: [] },
        },
      ]),
    );
    expect(venue.pois.map((p) => p.id)).toEqual(['p1', 'p2']);
    expect(venue.pois[0]).toMatchObject({ kind: 'poi', spaceId: 's1', categories: ['info'] });
    expect('spaceId' in venue.pois[1]!).toBe(false);
    expect(venue.get('p1')?.kind).toBe('poi');
    expect(venue.pointOf('p1')).toEqual({ position: venue.pois[0]!.position, levelId: 'l1' });
  });

  it.skipIf(harbourMall === undefined)('venue: fixture Harbour Mall parses with zero issues', () => {
    expect(validateVenue(harbourMall).issues).toEqual([]);
    expect(parseVenue(harbourMall).levels.length).toBeGreaterThan(0);
  });
});
