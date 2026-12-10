import type {
  FeatureId,
  LevelId,
  LngLat,
  Route,
  RouteFailureReason,
  RouteRequest,
  RouteResult,
  Venue,
  WayfindAdapter,
} from '../types.js';

export interface ConformanceCase {
  name: string;
  request: RouteRequest;
  expect:
    | { ok: true; minDistanceM: number; maxDistanceM: number; levelIds?: readonly LevelId[] }
    | { ok: false; reason: RouteFailureReason };
}
export interface ConformanceSuite {
  adapter: () => WayfindAdapter | Promise<WayfindAdapter>;
  cases: readonly ConformanceCase[];
  searchQuery?: { query: string; expectId: FeatureId };
}
export interface ConformanceResult { name: string; passed: boolean; detail?: string }

const LEG_SUM_TOLERANCE_M = 0.01;

function validCoordinate(point: LngLat): boolean {
  const [lng, lat] = point;
  return Number.isFinite(lng) && Number.isFinite(lat) && Math.abs(lng) <= 180 && Math.abs(lat) <= 90;
}

/** Returns a description of a segment's structural problem, or undefined. */
function segmentProblem(segment: Route['legs'][number]['segments'][number], levelIds: ReadonlySet<string>): string | undefined {
  if (!levelIds.has(segment.levelId)) return `segment on unknown level ${segment.levelId}`;
  if (segment.coordinates.length === 0) return 'a segment has no coordinates';
  const bad = segment.coordinates.find((point) => !validCoordinate(point));
  return bad === undefined ? undefined : `invalid [lng, lat] coordinate [${bad.join(', ')}]`;
}

/** Returns a description of the first structural problem in a route, or undefined. */
function routeProblem(route: Route, venue: Venue): string | undefined {
  const levelIds = new Set(venue.levels.map((level) => level.id));
  for (const id of route.levelIds) {
    if (!levelIds.has(id)) return `route.levelIds names unknown level ${id}`;
  }
  let legSum = 0;
  for (const leg of route.legs) {
    legSum += leg.distanceM;
    const problem = leg.segments.map((segment) => segmentProblem(segment, levelIds)).find((p) => p !== undefined);
    if (problem !== undefined) return problem;
  }
  if (Math.abs(route.distanceM - legSum) > LEG_SUM_TOLERANCE_M) {
    return `route.distanceM ${route.distanceM} differs from the sum of its legs ${legSum}`;
  }
  return undefined;
}

/** Returns a description of the mismatch between a result and a case's expectation, or undefined. */
function mismatch(result: RouteResult, expected: ConformanceCase['expect']): string | undefined {
  if (!expected.ok) {
    if (result.ok) return `expected failure ${expected.reason}, got a route`;
    return result.reason === expected.reason ? undefined : `expected ${expected.reason}, got ${result.reason}`;
  }
  if (!result.ok) return `expected a route, got ${result.reason}: ${result.message}`;
  const { distanceM } = result.route;
  if (distanceM < expected.minDistanceM || distanceM > expected.maxDistanceM) {
    return `distance ${distanceM} m is outside ${expected.minDistanceM} to ${expected.maxDistanceM} m`;
  }
  if (expected.levelIds !== undefined && result.route.levelIds.join(',') !== expected.levelIds.join(',')) {
    return `levels ${result.route.levelIds.join(',')} differ from ${expected.levelIds.join(',')}`;
  }
  return undefined;
}

async function attempt(name: string, check: () => Promise<string | undefined>): Promise<ConformanceResult> {
  try {
    const problem = await check();
    return problem === undefined ? { name, passed: true } : { name, passed: false, detail: problem };
  } catch (error) {
    return { name, passed: false, detail: `threw: ${error instanceof Error ? error.message : String(error)}` };
  }
}

async function routeCase(adapter: WayfindAdapter, venue: Venue, testCase: ConformanceCase): Promise<string | undefined> {
  const result = await adapter.route(testCase.request);
  const wrong = mismatch(result, testCase.expect);
  if (wrong !== undefined) return wrong;
  return result.ok ? routeProblem(result.route, venue) : undefined;
}

async function abortCheck(adapter: WayfindAdapter, suite: ConformanceSuite): Promise<string | undefined> {
  const first = suite.cases[0];
  if (first === undefined) return undefined;
  const Controller = (globalThis as { AbortController?: new () => { signal: AbortSignal; abort(): void } }).AbortController;
  if (Controller === undefined) return undefined;
  const controller = new Controller();
  controller.abort();
  const result = await adapter.route(first.request, { signal: controller.signal });
  return !result.ok && result.reason === 'aborted' ? undefined : 'an already-aborted signal did not resolve aborted';
}

async function searchCheck(adapter: WayfindAdapter, suite: ConformanceSuite): Promise<string | undefined> {
  if (adapter.capabilities.search !== true) return undefined;
  if (adapter.search === undefined) return 'capabilities.search is true but search is missing';
  if (suite.searchQuery === undefined) return undefined;
  const { query, expectId } = suite.searchQuery;
  const hits = await adapter.search(query);
  return hits.some((hit) => hit.id === expectId) ? undefined : `search "${query}" did not return ${expectId}`;
}

/** Runs the shared checks against one adapter. Needs no test framework: the caller asserts on the results. */
export async function runAdapterConformance(suite: ConformanceSuite): Promise<ConformanceResult[]> {
  const adapter = await suite.adapter();
  const results: ConformanceResult[] = [];
  let venue: Venue | undefined;

  const loads = await attempt('loadVenue resolves to a venue with at least one level', async () => {
    venue = await adapter.loadVenue();
    return venue.levels.length > 0 ? undefined : 'the venue has no levels';
  });
  const cached = await attempt('loadVenue returns the same object twice', async () => {
    const first = await adapter.loadVenue();
    const second = await adapter.loadVenue();
    return first === second ? undefined : 'two calls returned different objects';
  });
  const aborts = await attempt('an already-aborted signal resolves aborted', () => abortCheck(adapter, suite));
  results.push(loads, cached, aborts);
  // Sequential by design: results keep case order and a remote adapter is not hit in parallel.
  for (const testCase of suite.cases) {
    results.push(
      // NOSONAR: sequential by design, see the comment above
      await attempt(`route: ${testCase.name}`, async () =>
        venue === undefined ? 'the venue did not load' : routeCase(adapter, venue, testCase),
      ),
    );
  }
  results.push(await attempt('search returns the expected feature', () => searchCheck(adapter, suite)));
  return results;
}
