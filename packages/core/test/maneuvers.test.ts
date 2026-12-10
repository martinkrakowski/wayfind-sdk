import { describe, expect, it } from 'vitest';
import { buildManeuvers, formatManeuver, lineLengthM, parseVenue } from '@wayfind-sdk/core';
import type { LngLat, Maneuver, ResolvedEndpoint, RouteLeg, RouteSegment, Venue } from '@wayfind-sdk/core';
import { HARBOUR_MALL_ORIGIN, harbourMall, localToLngLat } from '@wayfind-sdk/fixtures';

const venue: Venue = parseVenue(harbourMall);
const L1 = 'level-1';
const pt = (x: number, y: number): LngLat => localToLngLat(HARBOUR_MALL_ORIGIN, x, y);
const line = (...xy: [number, number][]): LngLat[] => xy.map(([x, y]) => pt(x, y));

function endpoint(coords: LngLat, featureId?: string): ResolvedEndpoint {
  return {
    point: { position: coords, levelId: L1 },
    nodeId: 'n',
    snapDistanceM: 0,
    ...(featureId === undefined ? {} : { featureId }),
  };
}

function seg(levelId: string, coordinates: LngLat[], exitVia?: RouteSegment['exitVia']): RouteSegment {
  return { levelId, coordinates, distanceM: lineLengthM(coordinates), ...(exitVia ? { exitVia } : {}) };
}

function leg(segments: RouteSegment[], from?: string, to?: string): RouteLeg {
  const first = segments[0]!.coordinates[0]!;
  const lastSeg = segments[segments.length - 1]!;
  const last = lastSeg.coordinates[lastSeg.coordinates.length - 1]!;
  const distanceM = segments.reduce((sum, s) => sum + s.distanceM, 0);
  return {
    origin: endpoint(first, from),
    destination: endpoint(last, to),
    segments,
    distanceM,
    durationS: distanceM / 1.2,
    stepFree: true,
  };
}

const simple = (...xy: [number, number][]): Maneuver[] => buildManeuvers(leg([seg(L1, line(...xy))]), venue);
const types = (m: Maneuver[]): string[] => m.map((x) => x.type);

const westToBooks = leg(
  [seg(L1, line([0, 30], [10, 30], [50, 30], [50, 35]))],
  'op-west-entrance',
  'occ-tidewater-books',
);
const southToGuest = leg(
  [seg(L1, line([60, 0], [60, 30], [64, 30], [70, 30], [70, 25]))],
  'op-south-entrance',
  'occ-guest-services',
);

describe('maneuvers', () => {
  it('straight leg gives only depart and arrive', () => {
    const m = simple([0, 30], [20, 30], [60, 30]);
    expect(types(m)).toEqual(['depart', 'arrive']);
  });

  it('west entrance to Tidewater Books gives depart, left turn at 50 m, arrive after 5 m', () => {
    const m = buildManeuvers(westToBooks, venue);
    expect(types(m)).toEqual(['depart', 'turn', 'arrive']);
    const turn = m[1]!;
    expect(turn.type === 'turn' && turn.direction).toBe('left');
    expect(turn.offsetM).toBeCloseTo(50, 0);
    expect(m[2]!.distanceBeforeM).toBeCloseTo(5, 0);
  });

  it('that left turn names Northlight Optics', () => {
    const turn = buildManeuvers(westToBooks, venue)[1]!;
    expect(turn.type === 'turn' && turn.landmark?.spaceId).toBe('l1-s3');
    expect(turn.type === 'turn' && turn.landmark?.name).toBe('Northlight Optics');
  });

  it('destination space is never its own landmark', () => {
    const ids = buildManeuvers(westToBooks, venue).flatMap((m) =>
      m.type === 'turn' && m.landmark ? [m.landmark.spaceId] : [],
    );
    expect(ids).not.toContain('l1-n3');
  });

  it('south entrance to Guest Services gives two right turns; the first names Gull & Anchor Outfitters', () => {
    const turns = buildManeuvers(southToGuest, venue).filter((m) => m.type === 'turn');
    expect(turns).toHaveLength(2);
    for (const t of turns) expect(t.type === 'turn' && t.direction).toBe('right');
    const first = turns[0]!;
    expect(first.type === 'turn' && first.landmark?.name).toBe('Gull & Anchor Outfitters');
  });

  it('only the first leg of a via route starts with a departure', () => {
    const first = buildManeuvers(westToBooks, venue);
    const second = buildManeuvers(westToBooks, venue, { continuation: true });
    expect(first[0]?.type).toBe('depart');
    expect(types(second)).toEqual(['turn', 'arrive']);
    expect(second[0]?.distanceBeforeM).toBe(0);
    expect(second[1]?.offsetM).toBeCloseTo(first[2]!.offsetM, 6);
  });

  it('a landmark is not repeated on consecutive turns', () => {
    const turns = buildManeuvers(southToGuest, venue).filter((m) => m.type === 'turn');
    expect(turns[0]?.type === 'turn' && turns[0].landmark?.name).toBe('Gull & Anchor Outfitters');
    expect(turns[1]?.type === 'turn' && turns[1].landmark).toBeUndefined();
    expect(turns[1]?.type === 'turn' && turns[1].followsTurn).toBe(true);
    expect(formatManeuver(turns[1]!, { venue })).toBe('Then turn right');
  });

  it('level change carries connector type, levels and direction up', () => {
    const hop = { connectorId: 'conn-stairs', type: 'stairs' as const, toLevelId: 'level-2', durationS: 20 };
    const l = leg([
      seg(L1, line([0, 30], [24, 30]), hop),
      seg('level-2', line([24, 30], [30, 30])),
    ]);
    const m = buildManeuvers(l, venue);
    expect(types(m)).toEqual(['depart', 'level-change', 'arrive']);
    const change = m[1]!;
    expect(change.type === 'level-change' && change).toMatchObject({
      connectorId: 'conn-stairs',
      connectorType: 'stairs',
      fromLevelId: 'level-1',
      toLevelId: 'level-2',
      direction: 'up',
    });
    expect(change.at.levelId).toBe('level-1');
  });

  it('a 2 m jog between opposite turns is folded away', () => {
    const m = simple([0, 30], [20, 30], [20, 32], [40, 32]);
    expect(types(m)).toEqual(['depart', 'arrive']);
  });

  it('a 2 m jog between same-direction turns becomes one turn', () => {
    const m = simple([0, 30], [20, 30], [20, 32], [10, 32]);
    expect(types(m)).toEqual(['depart', 'turn', 'arrive']);
    const turn = m[1]!;
    expect(turn.type === 'turn' && turn.direction).toBe('u-turn');
    expect(turn.offsetM).toBeCloseTo(20, 0);
  });

  it('straight-through nodes under 2 degrees produce nothing', () => {
    const m = simple([0, 30], [20, 30], [40, 30.2], [60, 30]);
    expect(types(m)).toEqual(['depart', 'arrive']);
  });

  it('a short final edge keeps its turn', () => {
    const m = simple([0, 30], [20, 30], [20, 32]);
    expect(types(m)).toEqual(['depart', 'turn', 'arrive']);
    expect(m[2]!.distanceBeforeM).toBeCloseTo(2, 0);
  });

  it('offsets end at leg.distanceM and distanceBeforeM sums to it', () => {
    for (const l of [westToBooks, southToGuest]) {
      const m = buildManeuvers(l, venue);
      expect(Math.abs(m[m.length - 1]!.offsetM - l.distanceM)).toBeLessThan(0.01);
      expect(m.reduce((s, x) => s + x.distanceBeforeM, 0)).toBeCloseTo(l.distanceM, 6);
    }
  });

  it('single-coordinate leg gives depart and arrive at the same point', () => {
    const m = simple([10, 30]);
    expect(types(m)).toEqual(['depart', 'arrive']);
    expect(m[0]!.at).toEqual(m[1]!.at);
    expect(m[1]!.offsetM).toBe(0);
  });
});
