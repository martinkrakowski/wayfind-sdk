# Addendum: adapter interface (W12) and INDRZ adapter (W13)

This appends to `mvp.md`. Where the two differ, this file wins for the items it amends.

INDRZ endpoints below come from reading the public backend source, not from a live server. Paths marked "source-checked" exist in the source. Anything about response bodies or mounted paths is marked **verify against a live instance**.

INDRZ returns route geometry per floor plus a summary, not turn-by-turn instructions. Adapters therefore return geometry, and core's `buildManeuvers` produces the steps.

---

## Amendments to earlier sections of `mvp.md`

**A1. Section 1, package table.** Add:

| Package | Purpose | Runtime dependencies |
|---|---|---|
| `@wayfind-sdk/adapter-indrz` | Venue data, routing and search from an INDRZ server over HTTP | core |

**A2. Section 2.1, `types.ts`.** W1 appends the following. It also adds `'poi'` to `FeatureKind`, `RawFeature<Point, PoiProps>` to `VenueFeature`, `Poi` to `VenueEntity`, and `readonly pois: readonly Poi[]` to `Venue`.

```ts
// ---- Points of interest (added for backends that expose them) ----
export interface PoiProps { kind: 'poi'; id: FeatureId; levelId: LevelId; name: LocalizedString; categories: readonly string[]; spaceId?: FeatureId; ext?: Ext }
export interface Poi { readonly kind: 'poi'; readonly id: FeatureId; readonly levelId: LevelId; readonly position: LngLat; readonly name: LocalizedString; readonly categories: readonly string[]; readonly spaceId?: FeatureId; readonly ext?: Ext }

// ---- Adapter interface ----
export interface AdapterCapabilities {
  readonly accessibleRouting: boolean;
  /** native: the backend takes waypoints. chained: the adapter issues one request per leg. */
  readonly via: 'native' | 'chained' | 'none';
  readonly avoidConnectorTypes: boolean;
  readonly search: boolean;
  /** True when the adapter works with no network after loadVenue. */
  readonly offline: boolean;
}
export interface SearchOptions { limit?: number; levelId?: LevelId; locales?: readonly string[]; signal?: AbortSignal }
export interface SearchResult { readonly id: FeatureId; readonly kind: 'space' | 'occupant' | 'poi' | 'opening'; readonly label: string; readonly point?: VenuePoint; /** Higher is better. */ readonly score: number }
/** One backend: venue data, routing, and optionally search. */
export interface WayfindAdapter extends RoutingProvider {
  readonly id: string;
  readonly capabilities: AdapterCapabilities;
  loadVenue(options?: { signal?: AbortSignal }): Promise<Venue>;
  search?(query: string, options?: SearchOptions): Promise<SearchResult[]>;
}
export type AdapterErrorCode = 'network' | 'http' | 'unauthorized' | 'bad-response' | 'aborted';
export class AdapterError extends Error {
  readonly code: AdapterErrorCode; readonly status?: number;
  constructor(code: AdapterErrorCode, message: string, status?: number) { super(message); this.name = 'AdapterError'; this.code = code; this.status = status; }
}
```

**A3. Section 2.3, schema rules.** Add: `poi` is a Point on one level with a name and categories; optional `spaceId` says which space it sits in. A venue may have no nodes, edges or connectors when routing happens on a server.

**A4. Knock-on changes to earlier briefs.**
- **W1:** also scaffold `packages/adapter-indrz` (same skeleton as the others), the stub `packages/core/src/adapter.ts`, and `packages/core/src/testing/index.ts` exposed as the subpath `@wayfind-sdk/core/testing` (with its alias, listed before `@wayfind-sdk/core`). `core/src/index.ts` re-exports `adapter.ts`. The boundary check forbids `maplibre-gl` and `react` in `adapter-indrz`.
- **W2:** validate and parse `poi` (a dangling `levelId` or `spaceId` is an error). `pointOf` returns a POI's position. Add the test `venue: pois parse and resolve through pointOf`.
- **W3:** Harbour Mall has zero POIs; counts are unchanged.
- **W4:** a POI endpoint resolves to its `spaceId`'s nodes, else to the nearest node on its level within 50 m. Add the test `router: poi endpoint resolves through its space`.
- **W6:** POIs are not rendered in the MVP.
- **W9:** no change. A `WayfindAdapter` is a `RoutingProvider`, so it is passed as the `router` prop.

**A5. Section 2.4, module map.** Add:

| File | Owner |
|---|---|
| `packages/core/src/adapter.ts`, `packages/core/src/testing/{index,adapter-conformance}.ts` | W12 |
| `packages/adapter-indrz/src/{projection,endpoints,http,map-venue,map-route,map-search,adapter}.ts` | W13 |

**A6. Section 3, waves.** Replaces the wave list in `mvp.md`.

```
Wave 0:  W1
Wave 1:  W2   W3
Wave 2:  W4   W5   W6   W7   W8   W13
Wave 3:  W9   W11  W12
Wave 4:  W10
```

| Id | Title | Depends on |
|---|---|---|
| W12 | Core: adapter interface, GeoJSON adapter, conformance kit | W2, W3, W4, W13 (for the conformance run only) |
| W13 | INDRZ adapter | W2, W3 (core types and `parseVenue` only) |

The interface types land in W1, so W13 starts as soon as `parseVenue` exists. W12 comes after W4 because its GeoJSON adapter wraps the local router.

---

## W12. Core: adapter interface, GeoJSON adapter, conformance kit

**Depends on:** W2, W3, W4. Its last test file also needs W13.

**Files.**
- `packages/core/src/adapter.ts`
- `packages/core/src/testing/index.ts`, `packages/core/src/testing/adapter-conformance.ts`
- `packages/core/test/adapter.test.ts`
- `packages/adapter-indrz/test/conformance.test.ts`
- `docs/adapters.md`

**Public API.**
```ts
// adapter.ts
export type GeoJsonSource = VenueCollection | Venue | string | URL | (() => Promise<unknown>);
export interface GeoJsonAdapterOptions { fetch?: typeof fetch }
export function createGeoJsonAdapter(source: GeoJsonSource, options?: GeoJsonAdapterOptions): WayfindAdapter & { search(query: string, options?: SearchOptions): Promise<SearchResult[]> };
export function searchVenue(venue: Venue, query: string, options?: SearchOptions): SearchResult[];

// testing/adapter-conformance.ts (subpath @wayfind-sdk/core/testing)
export interface ConformanceCase { name: string; request: RouteRequest; expect: { ok: true; minDistanceM: number; maxDistanceM: number; levelIds?: readonly LevelId[] } | { ok: false; reason: RouteFailureReason } }
export interface ConformanceSuite { adapter: () => WayfindAdapter | Promise<WayfindAdapter>; cases: readonly ConformanceCase[]; searchQuery?: { query: string; expectId: FeatureId } }
export interface ConformanceResult { name: string; passed: boolean; detail?: string }
export function runAdapterConformance(suite: ConformanceSuite): Promise<ConformanceResult[]>;
```

**Behaviour rules.**
- `createGeoJsonAdapter` is the zero-backend mode.
  - Its `id` is `'geojson'`.
  - Capabilities: `accessibleRouting` true, `via` `'native'`, `avoidConnectorTypes` true, `search` true. `offline` is true unless the source is a string or URL.
- `loadVenue` accepts an already-parsed `Venue`, a raw collection, a URL (fetched with `options.fetch ?? globalThis.fetch`), or a loader function.
  - It parses with `parseVenue`, caches the result, and returns the same `Venue` on later calls.
  - Concurrent calls share one load.
  - A failed load is not cached.
- Load failures throw `AdapterError`: `network` when fetch rejects, `http` for a non-2xx status, `bad-response` for invalid JSON, `aborted` when the signal fires. A `VenueValidationError` propagates unchanged.
- `route` loads the venue if needed, then delegates to one `createLocalRouter(venue)` instance. It never rejects; a load failure becomes `{ ok: false, reason: 'provider-error' }`.
- `searchVenue` covers occupants, named spaces, POIs and entrance openings.
  - Normalise both sides: NFD, strip combining marks and apostrophes, lower-case, trim.
  - Score 3 when the label starts with the query, 2 when any word in it does, 1 for a substring, 0.5 for a category match.
  - Drop non-matches. Sort by score descending, then label.
  - `levelId` filters; `limit` defaults to 20. An empty query returns an empty array.
  - Labels are localised with `locales`.
- `runAdapterConformance` depends on no test framework. For every adapter it checks that:
  - `loadVenue` resolves to a venue with at least one level;
  - it returns the same object twice;
  - every level ID in every successful route exists in the venue;
  - each segment has at least one coordinate, and all coordinates are valid `[lng, lat]` (|lng| ≤ 180, |lat| ≤ 90);
  - `route.distanceM` equals the sum of its legs within 0.01 m;
  - an already-aborted signal resolves `aborted`;
  - `route` never rejects;
  - each case matches its expectation;
  - when `capabilities.search` is true, `search` exists and the query returns `expectId`.
- `docs/adapters.md` explains how to write an adapter: the interface, capability flags, the error and failure contracts, ID stability, coordinate order, and how to run the conformance kit. It lists the INDRZ adapter and the GeoJSON adapter as the two implementations, and names Spatial Map, Anyplace and OpenIndoorMaps as candidates with no code yet.

**Named tests.**
- `geojson adapter: loads from an object, a Venue, a URL and a loader function`
- `geojson adapter: loadVenue caches and shares concurrent loads`
- `geojson adapter: a failed load is retried on the next call`
- `geojson adapter: http 404 throws AdapterError http with status`
- `geojson adapter: invalid JSON throws AdapterError bad-response`
- `geojson adapter: route before loadVenue loads implicitly`
- `geojson adapter: route never rejects when the load fails`
- `geojson adapter: capabilities report offline false for a URL source`
- `search: prefix beats word-prefix beats substring beats category`
- `search: accents and case are ignored`
- `search: levelId and limit apply`
- `search: empty query returns nothing`
- `search: entrances and restrooms are findable`
- `conformance: GeoJSON adapter passes on Harbour Mall`
- `conformance: a deliberately broken adapter fails the lng/lat check`
- `conformance: INDRZ adapter passes against its recorded fixtures` (in `packages/adapter-indrz/test/conformance.test.ts`, using W13's fake fetch)

**Acceptance.**
```
npx vitest run packages/core/test/adapter.test.ts packages/adapter-indrz/test/conformance.test.ts
npm run check
```

**Out of scope.** Fuzzy or typo-tolerant search; caching to disk or IndexedDB; adapters for other backends; changing `RoutingProvider`.

---

## W13. INDRZ adapter

**Depends on:** W2, W3 (core types, `parseVenue`, and the Harbour Mall coordinates for fixtures).

**Package.** `@wayfind-sdk/adapter-indrz`. Do not use an `@indrz` scope or imply affiliation; the README says "an independent adapter for INDRZ servers".

**Licence position.** The brief assumed copyleft; backend 3.1.5 is under the Fair Core License 1.0 (see `docs/indrz-staging.md`). This package:
- talks to an INDRZ server over HTTP only;
- contains no INDRZ source, schema dumps or copied documentation;
- has field names and URL shapes written from observation of the public API surface.

Do not paste INDRZ code or its OpenAPI document into this repo.

**Files.**
- `packages/adapter-indrz/src/projection.ts`, `endpoints.ts`, `http.ts`, `map-venue.ts`, `map-route.ts`, `map-search.ts`, `adapter.ts`
- `packages/adapter-indrz/test/{projection,endpoints,http,map-venue,map-route,map-search,adapter}.test.ts`
- `packages/adapter-indrz/test/fake-fetch.ts`
- `packages/adapter-indrz/test/fixtures/*.json` and `packages/adapter-indrz/test/fixtures/README.md`
- `packages/adapter-indrz/scripts/record-fixtures.mjs`
- `packages/adapter-indrz/test/live.contract.test.ts`
- `packages/adapter-indrz/README.md` (replace)

**Public API.**
```ts
// adapter.ts
export interface IndrzAdapterOptions {
  /** Server root, e.g. https://maps.example.org. The adapter appends /api/v1/. */
  baseUrl: string;
  /** Sent as "Authorization: Token <token>". Use a read-only token; anything in a browser is public. */
  token?: string;
  /** Restrict the venue to one building. Required when the server holds several. */
  buildingId?: number;
  venueId?: string; venueName?: LocalizedString;
  fetch?: typeof fetch;
  /** INDRZ network_type value to connector type. Unmapped values fall back by request type. */
  networkTypeMap?: Readonly<Record<string, ConnectorType>>;
  walkingSpeedMps?: number;
  /** Default 'EPSG:3857'. */
  routeGeometryCrs?: 'EPSG:3857' | 'EPSG:4326';
}
export function createIndrzAdapter(options: IndrzAdapterOptions): WayfindAdapter & { search(query: string, options?: SearchOptions): Promise<SearchResult[]> };

// projection.ts
export function mercatorToLngLat(x: number, y: number): LngLat;   // EPSG:3857 to WGS84
export function lngLatToMercator(position: LngLat): [x: number, y: number];
// endpoints.ts
export function directionsPath(from: IndrzEndpoint, to: IndrzEndpoint, accessible: boolean): string;
export type IndrzEndpoint = { kind: 'space'; id: number } | { kind: 'poi'; id: number } | { kind: 'xyz'; x: number; y: number; floorNum: number };
// map-*.ts
export function mapVenue(input: { buildings: unknown; floors: unknown; spaces: unknown[]; pois: unknown }, options: IndrzAdapterOptions): VenueCollection;
export function mapRoute(response: unknown, context: MapRouteContext): RouteResult;
export function mapSearch(response: unknown, venue: Venue, options?: SearchOptions): SearchResult[];
```

**INDRZ endpoints relied on.** All are GET under `<baseUrl>/api/v1/`.

| Purpose | Path | Status |
|---|---|---|
| Buildings | `buildings/` | Pattern source-checked; mount point under `/api/v1/` is **verify against a live instance** |
| Floors of a building | `buildings/<buildingId>/floors/` | Same as above |
| Spaces on a floor | `buildings/<buildingId>/floors/<floorId>/spaces/` | Same as above |
| POIs | `poi/` | Source-checked |
| POI categories | `poi/category/` | Source-checked |
| Search | `search/<term>/` | Source-checked; response shape is **verify against a live instance** |
| Route, space to space | `directions/space=<id>&space=<id>&type=<0\|1>/` | Source-checked |
| Route, POI to POI | `directions/poi=<id>&poi=<id>&type=<0\|1>/` | Source-checked |
| Route, space to POI | `directions/space=<id>&poi=<id>&reversed=<true\|false>&type=<0\|1>/` | Source-checked |
| Route, POI to point | `directions/poi=<id>&xyz=<x>,<y>,<floor>&reversed=<true\|false>&type=<0\|1>/` | Source-checked |
| Route, point to point | `directions/<x>,<y>,<floor>&<x>,<y>,<floor>&<0\|1>/` | Source-checked |
| Token login (not called; documented only) | `api-token-auth/` | Source-checked |
| API description (used by the recording script only) | `schema/` | Source-checked |

Facts taken from the source, to be confirmed by the first live recording:
- `type=1` is the barrier-free route; `type=0` is the default.
- A route response is a GeoJSON FeatureCollection. Each line feature has `properties.floor` and `properties.network_type`. A top-level `route_info` object carries `start_name`, `end_name` and `route_markers`.
- Route failures arrive as HTTP 200 with an `error` key, sometimes with `reason`.
- Space features carry `id`, `short_name`, `long_name`, `name`, `floor_num`, `room_code`.
- Floors carry `id`, `short_name`, `floor_num`, `fk_building`.
- POI categories carry `cat_name`, `cat_name_en`, `cat_name_de`.

**Verify against a live instance.** Each item is isolated behind one function or option, so a correction is a one-file change.
- Whether list endpoints are paginated (`{ count, next, results }`). The client must handle both a bare array or FeatureCollection and the paginated wrapper.
- The CRS of space, POI and route geometry. The adapter assumes route input coordinates are EPSG:3857 and makes the output CRS an option.
- The names of the length and walk-time fields inside `route_info`.
- Whether route features arrive in travel order.
- The meaning of each `network_type` value.
- The number format the point patterns accept. The source patterns appear to require a decimal point in coordinates and one decimal place in the floor of `xyz=` forms, and do not appear to accept a negative northing.
- The auth header format (`Token <token>` is the Django REST Framework default).
- CORS behaviour for browser clients.

**Behaviour rules: data.**
- IDs are prefixed strings: `space:<id>`, `poi:<id>`, `level:<floorNum>`. They are stable only as long as the server's database IDs are; say so in the README.
- Levels:
  - One per distinct `floor_num` in scope.
  - `ordinal` is the floor's rank among the sorted distinct values, shifted so the value closest to 0 has ordinal 0.
  - `shortName` is the floor's `short_name`; `name` is the same.
  - Geometry is the largest polygon of the floor's outline when the server provides one, else the bounding rectangle of that floor's spaces.
- Spaces:
  - MultiPolygon or Polygon, reprojected to WGS84 when the source is in metres.
  - `name` is `short_name`, else `long_name`, else `room_code`.
  - `category` is `'other'` unless a configurable rule says otherwise.
  - Original fields are kept under `ext.indrz`.
- POIs: `name` is a localised map built from the available `name`, `name_en`, `name_de` fields. `categories` holds the category name.
- The venue has no nodes, edges, connectors, openings or occupants.
- `mapVenue` output must pass `validateVenue` with zero errors. Warnings such as `space-without-node` are expected.
- `loadVenue`:
  - Fetches buildings, then floors, then spaces per floor (at most four requests at a time), then POIs.
  - Caches the parsed venue.
  - With several buildings and no `buildingId`, throws `AdapterError('bad-response', …)` naming the available building IDs.

**Behaviour rules: routing.**
- Capabilities: `accessibleRouting` true, `via` `'chained'`, `avoidConnectorTypes` false, `search` true, `offline` false.
- Endpoint mapping:
  - `space:<id>` and `poi:<id>` use the ID forms.
  - A `VenuePoint` becomes an `xyz` endpoint in EPSG:3857 with the level's `floor_num`.
  - Any ID without one of those prefixes fails with `unknown-endpoint`.
  - Pairs with no direct URL form (POI to space, point to space, point to POI) use the matching form with `reversed=true`, or fall back to point-to-point using `venue.pointOf`.
- `directionsPath` formats coordinates with exactly two decimals, and floors with one decimal in the `xyz=` forms. It is a pure function with its own tests.
- `via` issues one request per leg in order and stops at the first failure.
- `avoidConnectorTypes` is ignored; the README says so.
- Mapping a response:
  - Group consecutive features by `properties.floor` into segments, in response order. Reproject and join the coordinates, removing duplicate joints.
  - Compute each segment's `distanceM` from the geometry with core's `lineLengthM`.
  - `durationS` is the server's walk time when a numeric field is found, else `distanceM / walkingSpeedMps`.
- Each floor change gets an `exitVia`:
  - `type` comes from `networkTypeMap`, else `'elevator'` for accessible requests and `'stairs'` otherwise.
  - `connectorId` is `indrz:transfer:<legIndex>:<n>`.
  - `durationS` is 0.
- `stepFree` is true only when the request was accessible.
- `ResolvedEndpoint.nodeId` is the endpoint's own ID (or `indrz:point`) and `snapDistanceM` is 0, because the server does the snapping.
- Failures:
  - A body with an `error` key maps to `unknown-endpoint` when the text mentions "no poi found" or "no space found".
  - Otherwise it maps to `no-route`. For an accessible request, retry once with `type=0`; if that succeeds, the reason is `no-accessible-route`.
  - HTTP 401 or 403, other HTTP errors, network failures and unparseable bodies all map to `provider-error`, with a message that says which.
  - An aborted signal maps to `aborted`.
- `route` never rejects.
- `http.ts`:
  - Builds URLs from `baseUrl` with exactly one slash before `api/v1/`.
  - Sends `Accept: application/json`, and the token header when configured.
  - Follows the `next` link of paginated lists.
  - Throws `AdapterError` with `unauthorized`, `http`, `network`, `bad-response` or `aborted`.
  - Never logs the token or includes it in an error message.
- `search` calls `search/<encoded term>/`, maps hits to `SearchResult` with the same ID prefixes, drops hits that are not in the loaded venue, and applies `limit` and `levelId`. Score is 1 minus the hit's rank over the hit count.

**Fixtures plan.** No INDRZ server is available, so tests run against JSON files through a fake fetch.
- `test/fake-fetch.ts` maps a request URL to a fixture file and records the calls and headers it saw. An unmapped URL fails the test.
- The first fixture set is **synthetic**. It is hand-written to the field names listed above and describes level 1 and level 2 of Harbour Mall, with coordinates converted to EPSG:3857 by `lngLatToMercator`. The first line of `test/fixtures/README.md` says: "Synthetic. Shaped from the public API surface, not captured from a server."
- Files:
  - `buildings.json`
  - `floors.json`
  - `spaces-floor-1.json`, `spaces-floor-2.json`
  - `spaces-paginated-page1.json`, `spaces-paginated-page2.json`
  - `poi.json`, `poi-category.json`
  - `search-books.json`
  - `route-space-space-one-floor.json`
  - `route-space-space-two-floors.json`
  - `route-space-space-two-floors-accessible.json`
  - `route-xyz-xyz.json`
  - `route-error-no-route.json`
  - `route-error-no-poi.json`
- `scripts/record-fixtures.mjs` reads `INDRZ_BASE_URL`, an optional `INDRZ_TOKEN`, and a small JSON list of IDs to query. It writes each response to a `recorded/` directory with the token stripped, and prints the top-level keys of each response so a reviewer can compare them with the assumptions above.
- Commit recorded files only from a server whose data you are allowed to publish. Recorded sets replace the synthetic set file by file. When that happens, every "verify against a live instance" item gets a test tied to a recorded file.
- `test/live.contract.test.ts` runs the conformance cases against a real server. It is skipped unless `INDRZ_BASE_URL` is set, and CI never sets it.

**Named tests.**
- `projection: mercator round-trips Harbour Mall's origin within 1 cm`
- `projection: known pair (0, 0) and (20037508.34, 0)`
- `endpoints: space to space, default and accessible`
- `endpoints: poi to poi`
- `endpoints: space to poi and its reversed form`
- `endpoints: point to point formats two decimals and the floor`
- `http: builds /api/v1/ URLs with and without a trailing slash on baseUrl`
- `http: sends the token header only when configured`
- `http: follows paginated next links`
- `http: 401 becomes AdapterError unauthorized without the token in the message`
- `http: invalid JSON becomes AdapterError bad-response`
- `map-venue: levels are ordered by floor number with ordinal 0 nearest zero`
- `map-venue: spaces are reprojected and named from short_name, long_name, then room_code`
- `map-venue: pois carry localised names and categories`
- `map-venue: output passes validateVenue with zero errors`
- `map-venue: several buildings without buildingId throws naming the ids`
- `map-route: one-floor response gives one segment whose distance matches the geometry`
- `map-route: two-floor response gives two segments and one exitVia`
- `map-route: accessible request marks stepFree and defaults the hop to elevator`
- `map-route: networkTypeMap overrides the hop type`
- `map-route: error body maps to no-route`
- `map-route: "no poi found" maps to unknown-endpoint`
- `adapter: loadVenue issues the expected requests and caches`
- `adapter: accessible failure retries once and reports no-accessible-route`
- `adapter: via chains two requests and sums the legs`
- `adapter: unprefixed id fails with unknown-endpoint and makes no request`
- `adapter: network failure resolves provider-error and never rejects`
- `adapter: aborted signal resolves aborted`
- `adapter: search maps hits and drops ids missing from the venue`
- `adapter: route output feeds buildManeuvers without throwing` (skip with `it.skipIf` until W5 lands)

**Acceptance.**
```
npx vitest run packages/adapter-indrz --exclude "**/conformance.test.ts"
npm run typecheck
npm run check:boundaries
npm run check
```
Optional, against a real server:
```
INDRZ_BASE_URL=https://your-instance INDRZ_TOKEN=... node packages/adapter-indrz/scripts/record-fixtures.mjs
INDRZ_BASE_URL=https://your-instance npx vitest run packages/adapter-indrz/test/live.contract.test.ts
```

**Out of scope.** Writing to the server; logging in to obtain a token; campus-wide multi-building venues; the book-finding and share endpoints; downloading the routing network for offline use; any INDRZ code; adapters for Spatial Map, Anyplace or OpenIndoorMaps.

---

## Addition to section 4 of `mvp.md` (known limits)

- The INDRZ adapter is built from the public API surface and synthetic fixtures. It has not been run against a server. Treat it as unverified until `live.contract.test.ts` passes on a real instance.
- INDRZ venues carry no client-side graph, so `rank`, offline routing and `avoidConnectorTypes` are unavailable through that adapter.
- INDRZ does not say which connector a floor change uses, so "stairs" or "elevator" in the steps is a default unless `networkTypeMap` is configured.
