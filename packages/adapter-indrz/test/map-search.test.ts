import { parseVenue } from '@wayfind-sdk/core';
import { describe, expect, it } from 'vitest';
import { mapSearch } from '../src/map-search.js';
import { mapVenue } from '../src/map-venue.js';
import { BASE_URL, fixtureJson } from './fake-fetch.js';

const venue = parseVenue(
  mapVenue(
    {
      buildings: fixtureJson('buildings.json'),
      floors: fixtureJson('floors.json'),
      spaces: [fixtureJson('spaces-floor-1.json'), fixtureJson('spaces-floor-2.json')],
      pois: fixtureJson('poi.json'),
    },
    { baseUrl: BASE_URL },
  ),
);
const response = fixtureJson('search-books.json');

describe('map-search', () => {
  it('maps hits, scores by rank and drops hits the venue does not hold', () => {
    const results = mapSearch(response, venue);
    expect(results.map((r) => [r.id, r.kind, r.label])).toEqual([
      ['space:202', 'space', 'Books and More'],
      ['poi:503', 'poi', 'Bookshop till'],
    ]);
    expect(results[0]?.score).toBe(1);
    expect(results[1]?.score).toBeCloseTo(1 - 1 / 3, 9);
    expect(results[0]?.point?.levelId).toBe('level:2');
  });

  it('applies limit and levelId', () => {
    expect(mapSearch(response, venue, { limit: 1 })).toHaveLength(1);
    expect(mapSearch(response, venue, { limit: 0 })).toEqual([]);
    expect(mapSearch(response, venue, { levelId: 'level:1' })).toEqual([]);
    expect(mapSearch(response, venue, { levelId: 'level:2' })).toHaveLength(2);
  });

  it('localises labels and ignores unreadable bodies', () => {
    const named = mapSearch([{ poi_id: 501 }], venue, { locales: ['de'] });
    expect(named[0]?.label).toBe('Auskunft');
    expect(mapSearch({ nothing: true }, venue)).toEqual([]);
    expect(mapSearch([{ poi_id: 501 }, { poi_id: 501 }], venue)).toHaveLength(1);
  });
});
