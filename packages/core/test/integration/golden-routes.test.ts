/// <reference types="node" />
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  buildManeuvers,
  createLocalRouter,
  formatManeuver,
  localize,
  parseVenue,
  validateVenue,
  type RouteEndpoint,
  type RouteRequest,
  type RouteResult,
} from '@wayfind-sdk/core';
import { harbourMall, harbourMallIds as ids } from '@wayfind-sdk/fixtures';

const venue = parseVenue(harbourMall);
const router = createLocalRouter(venue);

const GOLDEN_URL = new URL('./__golden__/routes.json', import.meta.url);
const VENUE_FORMAT_URL = new URL('../../../../docs/venue-format.md', import.meta.url);
const GETTING_STARTED_URL = new URL('../../../../docs/getting-started.md', import.meta.url);

interface GoldenCase {
  readonly name: string;
  readonly request: RouteRequest;
}

const books = 'occ-tidewater-books';
const kelp = 'occ-kelp-home';
const guest = 'occ-guest-services';

const CASES: readonly GoldenCase[] = [
  { name: 'west entrance to Tidewater Books', request: { origin: ids.westEntrance!, destination: books } },
  { name: 'west entrance to Kelp & Co. Home', request: { origin: ids.westEntrance!, destination: kelp } },
  { name: 'west entrance to Kelp & Co. Home, accessible', request: { origin: ids.westEntrance!, destination: kelp, accessible: true } },
  { name: 'Kelp & Co. Home to west entrance', request: { origin: kelp, destination: ids.westEntrance! } },
  { name: 'south entrance to Guest Services', request: { origin: ids.southEntrance!, destination: guest } },
  { name: 'east entrance to Starboard Cinema', request: { origin: ids.eastEntrance!, destination: ids.starboardCinema! } },
  {
    name: 'west entrance via Copper Kettle Café to Tidewater Books',
    request: { origin: ids.westEntrance!, via: [ids.copperKettle!], destination: books },
  },
  { name: 'west entrance to Pixel Arcade, accessible', request: { origin: ids.westEntrance!, destination: ids.pixelArcade!, accessible: true } },
];

const round1 = (value: number): number => Math.round(value * 10) / 10;

function nameOf(endpoint: RouteEndpoint): string | undefined {
  const entity = typeof endpoint === 'string' ? venue.get(endpoint) : undefined;
  return entity !== undefined && 'name' in entity ? localize(entity.name, ['en']) : undefined;
}

function summarise(request: RouteRequest, result: RouteResult): unknown {
  if (!result.ok) return { ok: false, reason: result.reason };
  const { route } = result;
  const connectorIds = route.legs.flatMap((leg) => leg.segments.flatMap((s) => (s.exitVia ? [s.exitVia.connectorId] : [])));
  const steps = route.legs.flatMap((leg, legIndex) => {
    const target = request.via?.[legIndex] ?? request.destination;
    const destinationName = nameOf(target);
    const options = destinationName === undefined ? { venue } : { venue, destinationName };
    return buildManeuvers(leg, venue, { continuation: legIndex > 0 }).map((m) => formatManeuver(m, options));
  });
  return {
    ok: true,
    distanceM: round1(route.distanceM),
    durationS: round1(route.durationS),
    levelIds: route.levelIds,
    connectorIds,
    steps,
  };
}

function summariseAll(): Record<string, unknown> {
  return Object.fromEntries(CASES.map((c) => [c.name, summarise(c.request, router.routeSync(c.request))]));
}

function readGolden(): unknown {
  return JSON.parse(readFileSync(fileURLToPath(GOLDEN_URL), 'utf8'));
}

describe('golden routes', () => {
  it('golden: each route summary matches routes.json', () => {
    const actual = summariseAll();
    if (process.env.UPDATE_GOLDEN === '1') {
      writeFileSync(fileURLToPath(GOLDEN_URL), `${JSON.stringify(actual, null, 2)}\n`);
    }
    expect(actual).toEqual(readGolden());
  });

  it('golden: the accessible Pixel Arcade request fails with no-accessible-route', () => {
    const result = router.routeSync({ origin: ids.westEntrance!, destination: ids.pixelArcade!, accessible: true });
    expect(result).toMatchObject({ ok: false, reason: 'no-accessible-route' });
  });

  it("golden: every successful route's manoeuvre offsets end at the leg distance", () => {
    let checked = 0;
    for (const { request } of CASES) {
      const result = router.routeSync(request);
      if (!result.ok) continue;
      for (const leg of result.route.legs) {
        const maneuvers = buildManeuvers(leg, venue);
        const last = maneuvers[maneuvers.length - 1]!;
        expect(last.type).toBe('arrive');
        expect(Math.abs(last.offsetM - leg.distanceM)).toBeLessThan(0.2);
        checked++;
      }
    }
    expect(checked).toBeGreaterThanOrEqual(8);
  });
});

/** The Node sample from docs/getting-started.md, run for real. Keep it identical to the document. */
const GETTING_STARTED_SAMPLE = `import { buildManeuvers, createLocalRouter, formatManeuver, parseVenue } from '@wayfind-sdk/core';
import { harbourMall } from '@wayfind-sdk/fixtures';

const venue = parseVenue(harbourMall);
const router = createLocalRouter(venue);

const result = router.routeSync({ origin: 'op-west-entrance', destination: 'occ-tidewater-books' });
if (!result.ok) throw new Error(result.message);

for (const leg of result.route.legs) {
  for (const maneuver of buildManeuvers(leg, venue)) {
    console.log(formatManeuver(maneuver, { venue, destinationName: 'Tidewater Books' }));
  }
}`;

function runGettingStartedSample(log: (line: string) => void): void {
  const result = router.routeSync({ origin: 'op-west-entrance', destination: 'occ-tidewater-books' });
  if (!result.ok) throw new Error(result.message);
  for (const leg of result.route.legs) {
    for (const maneuver of buildManeuvers(leg, venue)) {
      log(formatManeuver(maneuver, { venue, destinationName: 'Tidewater Books' }));
    }
  }
}

describe('docs', () => {
  it('docs: the getting-started Node sample runs and prints three steps', () => {
    const lines: string[] = [];
    runGettingStartedSample((line) => lines.push(line));
    expect(lines).toEqual(['Start walking', 'Turn left at Northlight Optics', 'Arrive at Tidewater Books']);
    expect(existsSync(fileURLToPath(GETTING_STARTED_URL))).toBe(true);
    expect(readFileSync(fileURLToPath(GETTING_STARTED_URL), 'utf8')).toContain(GETTING_STARTED_SAMPLE);
  });

  it('docs: the venue-format minimal example validates and routes', () => {
    const markdown = readFileSync(fileURLToPath(VENUE_FORMAT_URL), 'utf8');
    const start = markdown.indexOf('```json\n') + '```json\n'.length;
    const example: unknown = JSON.parse(markdown.slice(start, markdown.indexOf('\n```', start)));
    expect(validateVenue(example)).toEqual({ ok: true, issues: [] });
    const result = createLocalRouter(parseVenue(example)).routeSync({ origin: 'door', destination: 'cafe' });
    expect(result.ok).toBe(true);
  });
});
