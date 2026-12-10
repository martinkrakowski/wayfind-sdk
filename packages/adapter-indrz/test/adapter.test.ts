import * as core from '@wayfind-sdk/core';
import type { Maneuver, RouteLeg, Venue } from '@wayfind-sdk/core';
import { describe, expect, it } from 'vitest';
import { createIndrzAdapter } from '../src/adapter.js';
import { lngLatToMercator } from '../src/projection.js';
import { BASE_URL, VENUE_ROUTES, createFakeFetch } from './fake-fetch.js';
import type { FakeReply } from './fake-fetch.js';

const ONE_FLOOR = 'directions/space=101&space=102&type=0/';
const TWO_FLOORS = 'directions/space=101&space=201&type=0/';
const TWO_FLOORS_ACCESSIBLE = 'directions/space=101&space=201&type=1/';

function setup(extra: Record<string, FakeReply> = {}, options: Partial<Parameters<typeof createIndrzAdapter>[0]> = {}) {
  const routes: Record<string, FakeReply> = { ...VENUE_ROUTES, ...extra };
  const fake = createFakeFetch(routes);
  const adapter = createIndrzAdapter({ baseUrl: BASE_URL, fetch: fake.fetch, ...options });
  return { fake, adapter, routes };
}

const buildManeuvers = (core as unknown as {
  buildManeuvers?: (leg: RouteLeg, venue: Venue) => Maneuver[];
}).buildManeuvers;

describe('adapter', () => {
  it('declares its capabilities', () => {
    expect(setup().adapter.capabilities).toEqual({
      accessibleRouting: true,
      via: 'chained',
      avoidConnectorTypes: false,
      search: true,
      offline: false,
    });
  });

  it('loadVenue issues the expected requests and caches', async () => {
    const { adapter, fake } = setup();
    const [first, second] = await Promise.all([adapter.loadVenue(), adapter.loadVenue()]);
    const third = await adapter.loadVenue();
    expect(second).toBe(first);
    expect(third).toBe(first);
    expect(fake.paths()).toEqual([
      'buildings/',
      'buildings/1/floors/',
      'buildings/1/floors/11/spaces/',
      'buildings/1/floors/12/spaces/',
      'poi/',
    ]);
    expect(first.levels.map((l) => l.id)).toEqual(['level:1', 'level:2']);
  });

  it('loadVenue forgets a failed load so the next call retries', async () => {
    const { adapter, routes } = setup({ 'poi/': { status: 500, body: '' } });
    await expect(adapter.loadVenue()).rejects.toMatchObject({ code: 'http', status: 500 });
    routes['poi/'] = 'poi.json';
    expect((await adapter.loadVenue()).pois).toHaveLength(3);
  });

  it('loadVenue wraps invalid data as bad-response', async () => {
    const { adapter } = setup({ 'buildings/1/floors/': { status: 200, body: '[]' } });
    await expect(adapter.loadVenue()).rejects.toMatchObject({ code: 'bad-response' });
  });

  it('route: space to space on one floor needs no venue', async () => {
    const { adapter, fake } = setup({ [ONE_FLOOR]: 'route-space-space-one-floor.json' });
    const result = await adapter.route({ origin: 'space:101', destination: 'space:102' });
    expect(result.ok).toBe(true);
    expect(fake.paths()).toEqual([ONE_FLOOR]);
  });

  it('accessible failure retries once and reports no-accessible-route', async () => {
    const { adapter, fake } = setup({
      [TWO_FLOORS_ACCESSIBLE]: 'route-error-no-route.json',
      [TWO_FLOORS]: 'route-space-space-two-floors.json',
    });
    const result = await adapter.route({ origin: 'space:101', destination: 'space:201', accessible: true });
    expect(result).toMatchObject({ ok: false, reason: 'no-accessible-route' });
    expect(fake.paths()).toEqual([TWO_FLOORS_ACCESSIBLE, TWO_FLOORS]);
  });

  it('accessible failure with no route either way stays no-route', async () => {
    const { adapter } = setup({
      [TWO_FLOORS_ACCESSIBLE]: 'route-error-no-route.json',
      [TWO_FLOORS]: 'route-error-no-route.json',
    });
    expect(await adapter.route({ origin: 'space:101', destination: 'space:201', accessible: true })).toMatchObject({
      ok: false,
      reason: 'no-route',
    });
  });

  it('via chains two requests and sums the legs', async () => {
    const { adapter, fake } = setup({
      [ONE_FLOOR.replace('102', '105')]: 'route-space-space-one-floor.json',
      'directions/space=105&space=201&type=0/': 'route-space-space-two-floors.json',
    });
    const result = await adapter.route({ origin: 'space:101', via: ['space:105'], destination: 'space:201' });
    expect(fake.paths()).toHaveLength(2);
    if (!result.ok) throw new Error(result.message);
    expect(result.route.legs).toHaveLength(2);
    expect(result.route.distanceM).toBeCloseTo(result.route.legs.reduce((s, l) => s + l.distanceM, 0), 9);
    expect(result.route.levelIds).toEqual(['level:1', 'level:2']);
    expect(result.route.legs[1]?.segments[0]?.exitVia?.connectorId).toBe('indrz:transfer:1:0');
  });

  it('via stops at the first failing leg', async () => {
    const { adapter, fake } = setup({ [ONE_FLOOR.replace('102', '105')]: 'route-error-no-route.json' });
    const result = await adapter.route({ origin: 'space:101', via: ['space:105'], destination: 'space:201' });
    expect(result).toMatchObject({ ok: false, reason: 'no-route' });
    expect(fake.paths()).toHaveLength(1);
  });

  it('unprefixed id fails with unknown-endpoint and makes no request', async () => {
    const { adapter, fake } = setup();
    expect(await adapter.route({ origin: 'l1-n1', destination: 'space:101' })).toMatchObject({
      ok: false,
      reason: 'unknown-endpoint',
      endpoint: 'l1-n1',
    });
    expect(await adapter.route({ origin: 'space:101', via: ['poi:x'], destination: 'space:102' })).toMatchObject({
      reason: 'unknown-endpoint',
    });
    expect(fake.calls).toHaveLength(0);
  });

  it('a server that does not know an endpoint maps to unknown-endpoint', async () => {
    const { adapter } = setup({ 'directions/poi=999&poi=1&type=0/': 'route-error-no-poi.json' });
    expect(await adapter.route({ origin: 'poi:999', destination: 'poi:1' })).toMatchObject({
      ok: false,
      reason: 'unknown-endpoint',
    });
  });

  it('a point and a space fall back to point-to-point using the venue', async () => {
    const { adapter, fake, routes } = setup();
    const venue = await adapter.loadVenue();
    const point = { position: [-29.9995, 45.0003] as const, levelId: 'level:1' };
    const [x, y] = lngLatToMercator(point.position);
    const target = venue.pointOf('space:201');
    const [tx, ty] = lngLatToMercator(target?.position ?? [0, 0]);
    const path = `directions/${x.toFixed(2)},${y.toFixed(2)},1&${tx.toFixed(2)},${ty.toFixed(2)},2&0/`;
    routes[path] = 'route-xyz-xyz.json';
    const result = await adapter.route({ origin: point, destination: 'space:201' });
    expect(result.ok).toBe(true);
    expect(fake.paths().at(-1)).toBe(path);
    if (result.ok) expect(result.route.legs[0]?.origin.nodeId).toBe('indrz:point');
    expect(await adapter.route({ origin: point, destination: 'space:99999' })).toMatchObject({ reason: 'unknown-endpoint' });
  });

  it('network failure resolves provider-error and never rejects', async () => {
    const { adapter } = setup({ [ONE_FLOOR]: new TypeError('connect ECONNREFUSED') });
    const result = await adapter.route({ origin: 'space:101', destination: 'space:102' });
    expect(result).toMatchObject({ ok: false, reason: 'provider-error' });
    expect(!result.ok && result.message).toContain('network');
  });

  it('http errors resolve provider-error naming the failure, without the token', async () => {
    const { adapter } = setup({ [ONE_FLOOR]: { status: 401, body: '' } }, { token: 'secret-token' });
    const result = await adapter.route({ origin: 'space:101', destination: 'space:102' });
    expect(result).toMatchObject({ ok: false, reason: 'provider-error' });
    expect(!result.ok && result.message).toContain('unauthorized');
    expect(JSON.stringify(result)).not.toContain('secret-token');
    const garbled = setup({ [ONE_FLOOR]: { status: 200, body: 'not json' } });
    expect(await garbled.adapter.route({ origin: 'space:101', destination: 'space:102' })).toMatchObject({
      reason: 'provider-error',
    });
  });

  it('aborted signal resolves aborted', async () => {
    const { adapter, fake } = setup({ [ONE_FLOOR]: 'route-space-space-one-floor.json' });
    const controller = new AbortController();
    controller.abort();
    const result = await adapter.route({ origin: 'space:101', destination: 'space:102' }, { signal: controller.signal });
    expect(result).toMatchObject({ ok: false, reason: 'aborted' });
    expect(fake.calls).toHaveLength(0);
  });

  it('a signal that fires mid-request resolves aborted', async () => {
    const controller = new AbortController();
    const hanging = ((_url: string, init?: RequestInit) =>
      new Promise<Response>((_resolve, reject) => {
        if (init?.signal?.aborted === true) reject(new DOMException('aborted', 'AbortError'));
        init?.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')));
      })) as unknown as typeof fetch;
    const adapter = createIndrzAdapter({ baseUrl: BASE_URL, fetch: hanging });
    const pending = adapter.route({ origin: 'space:1', destination: 'space:2' }, { signal: controller.signal });
    controller.abort();
    expect(await pending).toMatchObject({ ok: false, reason: 'aborted' });
  });

  it('search maps hits and drops ids missing from the venue', async () => {
    const { adapter, fake } = setup({ 'search/books/': 'search-books.json', 'search/a%20b%2Fc/': '{"results":[]}' });
    const results = await adapter.search('books');
    expect(results.map((r) => r.id)).toEqual(['space:202', 'poi:503']);
    expect(results[0]?.score).toBe(1);
    expect((await adapter.search('books', { limit: 1 })).map((r) => r.id)).toEqual(['space:202']);
    expect(await adapter.search('   ')).toEqual([]);
    expect(fake.paths().filter((p) => p.startsWith('search/'))).toEqual(['search/books/', 'search/books/']);
  });

  it('search encodes the term and passes the token header', async () => {
    const { adapter, fake, routes } = setup({}, { token: 'secret-token' });
    routes['search/a%20b%2Fc/'] = { status: 200, body: '[]' };
    expect(await adapter.search('a b/c')).toEqual([]);
    expect(fake.paths().at(-1)).toBe('search/a%20b%2Fc/');
    expect(fake.calls.every((c) => c.headers.Authorization === 'Token secret-token')).toBe(true);
  });

  it('rejects options it cannot use at construction', () => {
    expect(() => createIndrzAdapter({ baseUrl: 'not a url' })).toThrow();
    expect(() => createIndrzAdapter({ baseUrl: 'file:///tmp' })).toThrow(TypeError);
  });

  it.skipIf(buildManeuvers === undefined)('route output feeds buildManeuvers without throwing', async () => {
    const { adapter } = setup({ [TWO_FLOORS]: 'route-space-space-two-floors.json' });
    const venue = await adapter.loadVenue();
    const result = await adapter.route({ origin: 'space:101', destination: 'space:201' });
    if (!result.ok) throw new Error(result.message);
    const leg = result.route.legs[0] as RouteLeg;
    expect(() => buildManeuvers?.(leg, venue)).not.toThrow();
  });
});
