import { describe, expect, it } from 'vitest';
import { createIndrzAdapter } from '../src/adapter.js';

// Runs against a real INDRZ server. Skipped unless INDRZ_BASE_URL is set; CI never sets it.
//   INDRZ_BASE_URL=https://your-instance [INDRZ_TOKEN=...] [INDRZ_BUILDING_ID=1] npx vitest run packages/adapter-indrz/test/live.contract.test.ts
const baseUrl = process.env.INDRZ_BASE_URL;
const token = process.env.INDRZ_TOKEN;
const buildingId = process.env.INDRZ_BUILDING_ID === undefined ? undefined : Number(process.env.INDRZ_BUILDING_ID);

describe.skipIf(baseUrl === undefined || baseUrl === '')('live contract: INDRZ server', () => {
  const adapter = () =>
    createIndrzAdapter({
      baseUrl: baseUrl ?? '',
      ...(token === undefined ? {} : { token }),
      ...(buildingId === undefined ? {} : { buildingId }),
    });

  it('loads a venue that validates', async () => {
    const venue = await adapter().loadVenue();
    expect(venue.levels.length).toBeGreaterThan(0);
    expect(venue.spaces.length).toBeGreaterThan(0);
  });

  it('routes between two spaces on the same venue', async () => {
    const live = adapter();
    const venue = await live.loadVenue();
    const [from, to] = venue.spaces;
    if (from === undefined || to === undefined) throw new Error('The venue needs at least two spaces');
    const result = await live.route({ origin: from.id, destination: to.id });
    expect(['ok', 'no-route']).toContain(result.ok ? 'ok' : result.reason);
  });

  it('searches and keeps only hits in the venue', async () => {
    const live = adapter();
    const venue = await live.loadVenue();
    const name = venue.spaces.find((s) => typeof s.name === 'string')?.name;
    if (typeof name !== 'string') return;
    const results = await live.search(name);
    for (const hit of results) expect(venue.get(hit.id)).toBeDefined();
  });
});
