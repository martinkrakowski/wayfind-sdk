import { describe, expect, it } from 'vitest';
import { createIndrzAdapter } from '../src/adapter.js';

// Runs against a real INDRZ server. Skipped unless INDRZ_BASE_URL or INDRZ_TOKEN is set; CI sets neither.
//   INDRZ_BASE_URL=https://your-instance [INDRZ_TOKEN=...] [INDRZ_BUILDING_ID=1] npx vitest run packages/adapter-indrz/test/live.contract.test.ts
// With only INDRZ_TOKEN set it uses the staging server (docs/indrz-staging.md), building 1.
const STAGING_URL = 'https://wayfinding-sdk.solstice.krakowski.cloud';
const token = process.env.INDRZ_TOKEN;
const explicitUrl = process.env.INDRZ_BASE_URL;
const baseUrl = explicitUrl === undefined || explicitUrl === '' ? (token === undefined || token === '' ? undefined : STAGING_URL) : explicitUrl;
const usingStaging = explicitUrl === undefined || explicitUrl === '';
const buildingId = process.env.INDRZ_BUILDING_ID === undefined ? (usingStaging ? 1 : undefined) : Number(process.env.INDRZ_BUILDING_ID);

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

  it('routes between levels, and does not call a route with stairs or an escalator step-free', async () => {
    const live = adapter();
    const venue = await live.loadVenue();
    const upper = venue.spaces.find((s) => s.levelId !== venue.levels[0]?.id);
    const lower = venue.spaces.find((s) => s.levelId === venue.levels[0]?.id);
    if (upper === undefined || lower === undefined) return;
    for (const accessible of [false, true]) {
      const result = await live.route({ origin: lower.id, destination: upper.id, accessible });
      if (!result.ok) continue;
      expect(result.route.levelIds.length).toBeGreaterThan(1);
      const hops = result.route.legs.flatMap((l) => l.segments.map((s) => s.exitVia?.type));
      if (hops.includes('stairs') || hops.includes('escalator')) expect(result.route.stepFree).toBe(false);
    }
  });

  it('routes between two POIs in the direction asked', async () => {
    const live = adapter();
    const venue = await live.loadVenue();
    const [a, b] = venue.pois.filter((p, i, all) => p.levelId !== all[0]?.levelId || i === 0);
    if (a === undefined || b === undefined) return;
    const result = await live.route({ origin: a.id, destination: b.id });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.route.legs[0]?.segments[0]?.levelId).toBe(a.levelId);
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
