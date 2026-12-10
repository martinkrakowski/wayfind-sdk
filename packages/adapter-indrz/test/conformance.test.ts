import { runAdapterConformance } from '@wayfind-sdk/core/testing';
import { describe, expect, it } from 'vitest';
import { createIndrzAdapter } from '../src/adapter.js';
import { BASE_URL, VENUE_ROUTES, createFakeFetch } from './fake-fetch.js';

const routes = {
  ...VENUE_ROUTES,
  'directions/space=101&space=102&type=0/': 'route-space-space-one-floor.json',
  'directions/space=101&space=201&type=0/': 'route-space-space-two-floors.json',
  'directions/space=101&space=201&type=1/': 'route-space-space-two-floors-accessible.json',
  'directions/poi=999&poi=1&type=0/': 'route-error-no-poi.json',
  'search/books/': 'search-books.json',
} as const;

describe('conformance', () => {
  it('conformance: INDRZ adapter passes against its recorded fixtures', async () => {
    const results = await runAdapterConformance({
      adapter: () => createIndrzAdapter({ baseUrl: BASE_URL, fetch: createFakeFetch(routes).fetch }),
      cases: [
        {
          name: 'space to space on one floor',
          request: { origin: 'space:101', destination: 'space:102' },
          expect: { ok: true, minDistanceM: 1, maxDistanceM: 500, levelIds: ['level:1'] },
        },
        {
          name: 'space to space across two floors',
          request: { origin: 'space:101', destination: 'space:201' },
          expect: { ok: true, minDistanceM: 1, maxDistanceM: 500, levelIds: ['level:1', 'level:2'] },
        },
        {
          name: 'accessible request across two floors',
          request: { origin: 'space:101', destination: 'space:201', accessible: true },
          expect: { ok: true, minDistanceM: 1, maxDistanceM: 500 },
        },
        {
          name: 'an id with no prefix is an unknown endpoint',
          request: { origin: 'l1-n1', destination: 'space:101' },
          expect: { ok: false, reason: 'unknown-endpoint' },
        },
        {
          name: 'a server that does not know the endpoint',
          request: { origin: 'poi:999', destination: 'poi:1' },
          expect: { ok: false, reason: 'unknown-endpoint' },
        },
      ],
      searchQuery: { query: 'books', expectId: 'space:202' },
    });
    const failed = results.filter((r) => !r.passed);
    expect(failed).toEqual([]);
    expect(results.length).toBeGreaterThan(5);
  });
});
