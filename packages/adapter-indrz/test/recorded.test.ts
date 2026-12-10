import { describe, expect, it } from 'vitest';
import { createIndrzAdapter } from '../src/adapter.js';
import { mapRoute } from '../src/map-route.js';
import { BASE_URL, createFakeFetch, fixtureJson } from './fake-fetch.js';
import type { FakeReply } from './fake-fetch.js';

// Replays responses recorded from a staging server loaded with Greenfield Commons (levels L1, L2;
// see docs/indrz-staging.md). Ids are the server's: space 9 is a department store on level 0,
// space 55 a cafe on level 1, poi 1 and poi 40 sit on levels 0 and 1.
const rec = (name: string): string => `recorded/${name}.json`;

const ROUTES: Record<string, FakeReply> = {
  'buildings/': rec('buildings'),
  'buildings/1/floors/': rec('floors'),
  'space/': rec('space'),
  'space/?limit=50&offset=50': rec('space-page-2'),
  'poi/category/': rec('poi-category'),
  'poi/': rec('poi'),
  'poi/?limit=50&offset=50': rec('poi-page-2'),
  'search/Almond/': rec('search'),
  'directions/space=9&space=55&type=0/': rec('route-space-space'),
  'directions/space=9&space=55&type=1/': rec('route-space-space-accessible'),
  'directions/poi=1&poi=40&type=0/': rec('route-poi-poi'),
  'directions/space=9&poi=40&type=0/': rec('route-space-poi'),
  'directions/space=9&poi=40&reversed=true&type=0/': rec('route-poi-space'),
  'directions/space=9&space=9999999&type=0/': rec('route-error-no-space'),
};

function setup() {
  const fake = createFakeFetch(ROUTES);
  return { fake, adapter: createIndrzAdapter({ baseUrl: BASE_URL, fetch: fake.fetch, buildingId: 1 }) };
}

const serverLengthM = (name: string): number => {
  const body = fixtureJson(rec(name)) as { route_info: { route_length: string } };
  return Number(body.route_info.route_length);
};

describe('recorded INDRZ responses', () => {
  it('loads a two-level venue, following every page and naming POI categories', async () => {
    const { adapter, fake } = setup();
    const venue = await adapter.loadVenue();
    expect(venue.levels.map((l) => [l.id, l.ordinal])).toEqual([['level:0', 0], ['level:1', 1]]);
    expect(venue.spaces).toHaveLength(80);
    expect(venue.pois).toHaveLength(65);
    expect(venue.get('poi:1')).toMatchObject({ categories: ['shopping'], levelId: 'level:0' });
    expect(fake.paths()).toContain('space/?limit=50&offset=50');
    expect(fake.paths()).toContain('poi/?limit=50&offset=50');
    expect(venue.get('space:55')).toMatchObject({ name: 'Almond Tree Café', levelId: 'level:1' });
  });

  it('routes across levels with the same length the server reports', async () => {
    const { adapter } = setup();
    const result = await adapter.route({ origin: 'space:9', destination: 'space:55' });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.route.levelIds).toEqual(['level:0', 'level:1']);
    expect(result.route.legs[0]?.segments[0]?.exitVia).toMatchObject({ type: 'stairs', toLevelId: 'level:1' });
    // Each recorded line is stored in one direction whatever way the route walks it; the adapter
    // turns them to meet, so the distance matches the server's rather than zig-zagging.
    expect(result.route.distanceM).toBeGreaterThan(serverLengthM('route-space-space') - 3);
    expect(result.route.distanceM).toBeLessThan(serverLengthM('route-space-space') + 3);
    expect(result.route.durationS).toBeCloseTo(36.7, 1);
  });

  it('does not call an escalator route step-free', async () => {
    const { adapter } = setup();
    const result = await adapter.route({ origin: 'space:9', destination: 'space:55', accessible: true });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.route.legs[0]?.segments[0]?.exitVia?.type).toBe('escalator');
    expect(result.route.stepFree).toBe(false);
  });

  it('routes poi to poi, and space to poi in the direction asked', async () => {
    const { adapter } = setup();
    for (const [origin, destination, name, first, last] of [
      ['poi:1', 'poi:40', 'route-poi-poi', 'level:0', 'level:1'],
      ['space:9', 'poi:40', 'route-space-poi', 'level:0', 'level:1'],
      ['poi:40', 'space:9', 'route-poi-space', 'level:1', 'level:0'],
    ] as const) {
      const result = await adapter.route({ origin, destination });
      expect(result.ok).toBe(true);
      if (!result.ok) continue;
      expect(result.route.levelIds).toEqual([first, last]);
      expect(Math.abs(result.route.distanceM - serverLengthM(name))).toBeLessThan(3);
    }
  });

  it('maps a point-to-point route and skips the marker feature', () => {
    const body = fixtureJson(rec('route-xyz-xyz'));
    const result = mapRoute(body, {
      accessible: false,
      legIndex: 0,
      origin: { nodeId: 'indrz:point' },
      destination: { nodeId: 'indrz:point' },
      walkingSpeedMps: 1.2,
    });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.route.levelIds).toContain('level:1');
  });

  it('reads a not-found error body as unknown-endpoint', async () => {
    const { adapter } = setup();
    const result = await adapter.route({ origin: 'space:9', destination: 'space:9999999' });
    expect(result).toMatchObject({ ok: false, reason: 'unknown-endpoint' });
  });

  it('finds spaces and POIs by the type the server puts in src_icon', async () => {
    const { adapter } = setup();
    const hits = await adapter.search('Almond');
    expect(hits.map((h) => h.id).sort((a, b) => a.localeCompare(b))).toEqual(['poi:37', 'space:55']);
    expect(hits.find((h) => h.id === 'space:55')?.kind).toBe('space');
  });
});
