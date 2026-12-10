import { describe, expect, it } from 'vitest';
import { harbourMall } from '@wayfind-sdk/fixtures';
import { runAdapterConformance } from '@wayfind-sdk/core/testing';
import {
  AdapterError,
  VenueValidationError,
  createGeoJsonAdapter,
  parseVenue,
  searchVenue,
  type RouteRequest,
  type VenueCollection,
  type WayfindAdapter,
} from '@wayfind-sdk/core';

const collection = harbourMall as VenueCollection;
const venue = parseVenue(collection);
const request: RouteRequest = { origin: 'op-west-entrance', destination: 'occ-tidewater-books' };

function jsonFetch(body: string, status = 200): { fetch: typeof fetch; calls: string[] } {
  const calls: string[] = [];
  const fakeFetch = (input: string | URL | Request): Promise<Response> => {
    calls.push(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url);
    return Promise.resolve(new Response(body, { status }));
  };
  return { fetch: fakeFetch as typeof fetch, calls };
}

describe('geojson adapter', () => {
  it('geojson adapter: loads from an object, a Venue, a URL and a loader function', async () => {
    const { fetch: fakeFetch, calls } = jsonFetch(JSON.stringify(collection));
    const sources = [
      collection,
      venue,
      'https://example.test/venue.json',
      new URL('https://example.test/other.json'),
      () => Promise.resolve(collection),
    ];
    for (const source of sources) {
      const adapter = createGeoJsonAdapter(source, { fetch: fakeFetch });
      // Sequential by design: each source is checked on its own.
      // eslint-disable-next-line no-await-in-loop
      const loaded = await adapter.loadVenue();
      expect(loaded.levels).toHaveLength(2);
    }
    expect(calls).toEqual(['https://example.test/venue.json', 'https://example.test/other.json']);
  });

  it('geojson adapter: loadVenue caches and shares concurrent loads', async () => {
    let loads = 0;
    const adapter = createGeoJsonAdapter(() => {
      loads += 1;
      return Promise.resolve(collection);
    });
    const [a, b] = await Promise.all([adapter.loadVenue(), adapter.loadVenue()]);
    expect(b).toBe(a);
    expect(await adapter.loadVenue()).toBe(a);
    expect(loads).toBe(1);
  });

  it('geojson adapter: a failed load is retried on the next call', async () => {
    let loads = 0;
    const adapter = createGeoJsonAdapter(() => {
      loads += 1;
      return loads === 1 ? Promise.reject(new Error('down')) : Promise.resolve(collection);
    });
    await expect(adapter.loadVenue()).rejects.toMatchObject({ code: 'network' });
    expect((await adapter.loadVenue()).levels).toHaveLength(2);
    expect(loads).toBe(2);
  });

  it('geojson adapter: http 404 throws AdapterError http with status', async () => {
    const adapter = createGeoJsonAdapter('https://example.test/v.json', { fetch: jsonFetch('', 404).fetch });
    const error = await adapter.loadVenue().catch((e: unknown) => e);
    expect(error).toBeInstanceOf(AdapterError);
    expect(error).toMatchObject({ code: 'http', status: 404 });
  });

  it('geojson adapter: invalid JSON throws AdapterError bad-response', async () => {
    const adapter = createGeoJsonAdapter('https://example.test/v.json', { fetch: jsonFetch('{nope').fetch });
    await expect(adapter.loadVenue()).rejects.toMatchObject({ code: 'bad-response' });
  });

  it('geojson adapter: a rejected fetch is a network error and an invalid venue propagates', async () => {
    const failing = (() => Promise.reject(new TypeError('offline'))) as unknown as typeof fetch;
    await expect(createGeoJsonAdapter('https://example.test/v.json', { fetch: failing }).loadVenue()).rejects.toMatchObject({
      code: 'network',
    });
    await expect(createGeoJsonAdapter({} as VenueCollection).loadVenue()).rejects.toBeInstanceOf(VenueValidationError);
  });

  it('geojson adapter: an aborted signal throws aborted', async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(createGeoJsonAdapter(collection).loadVenue({ signal: controller.signal })).rejects.toMatchObject({
      code: 'aborted',
    });
  });

  it('geojson adapter: route before loadVenue loads implicitly', async () => {
    const adapter = createGeoJsonAdapter(collection);
    const result = await adapter.route(request);
    expect(result.ok).toBe(true);
    expect(result.ok && Math.abs(result.route.distanceM - 55)).toBeLessThan(0.2);
  });

  it('geojson adapter: route never rejects when the load fails', async () => {
    const adapter = createGeoJsonAdapter(() => Promise.reject(new Error('down')));
    expect(await adapter.route(request)).toMatchObject({ ok: false, reason: 'provider-error' });
  });

  it('geojson adapter: capabilities report offline false for a URL source', () => {
    expect(createGeoJsonAdapter('https://example.test/v.json').capabilities.offline).toBe(false);
    expect(createGeoJsonAdapter(new URL('https://example.test/v.json')).capabilities.offline).toBe(false);
    expect(createGeoJsonAdapter(collection).capabilities).toEqual({
      accessibleRouting: true,
      via: 'native',
      avoidConnectorTypes: true,
      search: true,
      offline: true,
    });
    expect(createGeoJsonAdapter(collection).id).toBe('geojson');
  });
});

describe('search', () => {
  const synthetic = parseVenue({
    ...collection,
    features: [
      ...collection.features,
      { type: 'Feature', geometry: null, properties: { kind: 'occupant', id: 'occ-t1', name: 'Cafe Tide', categories: ['food'], spaceIds: ['l1-n1'] } },
      { type: 'Feature', geometry: null, properties: { kind: 'occupant', id: 'occ-t2', name: 'Blue Tide Shop', categories: ['gifts'], spaceIds: ['l1-n1'] } },
      { type: 'Feature', geometry: null, properties: { kind: 'occupant', id: 'occ-t3', name: 'Seatidement', categories: ['gifts'], spaceIds: ['l1-n1'] } },
      { type: 'Feature', geometry: null, properties: { kind: 'occupant', id: 'occ-t4', name: 'Anchor', categories: ['tide gear'], spaceIds: ['l1-n1'] } },
      { type: 'Feature', geometry: null, properties: { kind: 'occupant', id: 'occ-t0', name: 'Tidepool', categories: [], spaceIds: ['l1-n1'] } },
      { type: 'Feature', geometry: null, properties: { kind: 'occupant', id: 'occ-acc', name: { en: "L'Étoile Café" }, categories: [], spaceIds: ['l2-n1'] } },
    ],
  } as VenueCollection);

  it('search: prefix beats word-prefix beats substring beats category', () => {
    const hits = searchVenue(synthetic, 'tide').filter((h) => /^occ-t\d$/.test(h.id));
    expect(hits.map((h) => [h.id, h.score])).toEqual([
      ['occ-t0', 3],
      ['occ-t2', 2],
      ['occ-t1', 2],
      ['occ-t3', 1],
      ['occ-t4', 0.5],
    ]);
  });

  it('search: accents and case are ignored', () => {
    expect(searchVenue(synthetic, 'LETOILE cafe').map((h) => h.id)).toEqual(['occ-acc']);
    expect(searchVenue(synthetic, "l’etoile")[0]?.id).toBe('occ-acc');
  });

  it('search: levelId and limit apply', () => {
    const all = searchVenue(venue, 'e');
    expect(all.length).toBeGreaterThan(2);
    expect(searchVenue(venue, 'e', { limit: 2 })).toHaveLength(2);
    const level2 = searchVenue(venue, 'e', { levelId: 'level-2' });
    expect(level2.length).toBeGreaterThan(0);
    expect(level2.length).toBeLessThan(all.length);
    for (const hit of level2) expect(hit.point?.levelId).toBe('level-2');
  });

  it('search: empty query returns nothing', () => {
    expect(searchVenue(venue, '')).toEqual([]);
    expect(searchVenue(venue, '   ')).toEqual([]);
  });

  it('search: entrances and restrooms are findable', async () => {
    expect(searchVenue(venue, 'west parking')[0]).toMatchObject({ id: 'op-west-entrance', kind: 'opening' });
    expect(searchVenue(venue, 'restroom').map((h) => h.kind)).toContain('space');
    const adapter = createGeoJsonAdapter(collection);
    expect((await adapter.search('tidewater')).map((h) => h.id)).toContain('occ-tidewater-books');
  });
});

describe('conformance', () => {
  const suite = (adapter: () => WayfindAdapter) => ({
    adapter,
    cases: [
      {
        name: 'west entrance to Tidewater Books',
        request,
        expect: { ok: true as const, minDistanceM: 54, maxDistanceM: 56, levelIds: ['level-1'] },
      },
      {
        name: 'unknown endpoint',
        request: { origin: 'nowhere', destination: 'occ-tidewater-books' },
        expect: { ok: false as const, reason: 'unknown-endpoint' as const },
      },
    ],
    searchQuery: { query: 'tidewater', expectId: 'occ-tidewater-books' },
  });

  it('conformance: GeoJSON adapter passes on Harbour Mall', async () => {
    const results = await runAdapterConformance(suite(() => createGeoJsonAdapter(collection)));
    expect(results.filter((r) => !r.passed)).toEqual([]);
    expect(results.length).toBeGreaterThanOrEqual(6);
  });

  it('conformance: a deliberately broken adapter fails the lng/lat check', async () => {
    const good = createGeoJsonAdapter(collection);
    const broken: WayfindAdapter = {
      ...good,
      route: async (req, options) => {
        const result = await good.route(req, options);
        if (!result.ok) return result;
        const route = {
          ...result.route,
          legs: result.route.legs.map((leg) => ({
            ...leg,
            segments: leg.segments.map((s) => ({ ...s, coordinates: s.coordinates.map(([lng, lat]) => [lat + 200, lng] as [number, number]) })),
          })),
        };
        return { ok: true, route };
      },
    };
    const results = await runAdapterConformance(suite(() => broken));
    const failed = results.filter((r) => !r.passed);
    expect(failed.length).toBeGreaterThan(0);
    expect(failed[0]?.detail).toContain('[lng, lat]');
  });
});
