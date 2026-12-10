# Writing an adapter

An adapter connects wayfind-sdk to one backend: it supplies the venue, answers route requests and, optionally, search. The interface lives in `@wayfind-sdk/core`; a conformance kit in `@wayfind-sdk/core/testing` checks an implementation.

## The interface

```ts
interface WayfindAdapter extends RoutingProvider {
  readonly id: string;
  readonly capabilities: AdapterCapabilities;
  loadVenue(options?: { signal?: AbortSignal }): Promise<Venue>;
  search?(query: string, options?: SearchOptions): Promise<SearchResult[]>;
}
```

A `WayfindAdapter` is a `RoutingProvider`, so it can be passed as the `router` prop of the React `WayfindProvider` or used anywhere a router is expected.

## Capability flags

| Flag | Meaning |
|---|---|
| `accessibleRouting` | The backend honours `accessible: true` (step-free). |
| `via` | `native`: the backend takes waypoints. `chained`: the adapter issues one request per leg. `none`: `via` is unsupported. |
| `avoidConnectorTypes` | The backend honours `avoidConnectorTypes`. |
| `search` | `search` exists and works. |
| `offline` | The adapter needs no network after `loadVenue`. |

Report what is true. Callers use these flags to decide what to offer.

## Contracts

- **`loadVenue`** resolves to a `Venue` built with `parseVenue`. It returns the same object on later calls, shares one load between concurrent calls, and does not cache a failure.
- **Errors from loading and search** are `AdapterError` with a `code`: `network` (the request could not be made), `http` (non-2xx; `status` is set), `unauthorized`, `bad-response` (unparseable or unexpected body) or `aborted`. A `VenueValidationError` from `parseVenue` may propagate unchanged.
- **`route` never rejects.** Every failure resolves to `{ ok: false, reason, message }` with one of the `RouteFailureReason` values; use `provider-error` for anything else. An already-aborted signal resolves `aborted`.
- **Never put credentials in an error message.**
- **IDs** must be stable between `loadVenue` and `route`: an id the venue exposes is an id `route` accepts. If an id depends on the backend's database keys, say so in your README.
- **Coordinates** are `[lng, lat]` in degrees (WGS 84), longitude first. Convert projected coordinates inside the adapter. Every route segment has at least one coordinate.
- **Distances** are metres. `route.distanceM` equals the sum of its legs.
- **Geometry only.** Return route geometry; core's `buildManeuvers` writes the steps.

A venue may have no nodes, edges or connectors when routing happens on a server.

## Running the conformance kit

`runAdapterConformance` depends on no test framework. It returns one result per check; assert that none failed.

```ts
import { runAdapterConformance } from '@wayfind-sdk/core/testing';

const results = await runAdapterConformance({
  adapter: () => createMyAdapter({ /* ... */ }),
  cases: [
    {
      name: 'entrance to a shop',
      request: { origin: 'entrance', destination: 'shop' },
      expect: { ok: true, minDistanceM: 40, maxDistanceM: 70 },
    },
    { name: 'unknown id', request: { origin: 'nope', destination: 'shop' }, expect: { ok: false, reason: 'unknown-endpoint' } },
  ],
  searchQuery: { query: 'shop', expectId: 'shop' },
});
expect(results.filter((r) => !r.passed)).toEqual([]);
```

For every adapter it checks that `loadVenue` returns a venue with a level and the same object twice; that every level id in a successful route exists in the venue; that segments have valid `[lng, lat]` coordinates; that `route.distanceM` matches its legs within 0.01 m; that an aborted signal resolves `aborted`; that `route` never rejects; that each case matches; and, when `capabilities.search` is true, that the query returns `expectId`.

## Implementations

- **GeoJSON adapter** (`createGeoJsonAdapter` in core): no backend. Takes a parsed `Venue`, a raw collection, a URL or a loader function, and routes and searches on the client. See the README.
- **INDRZ adapter** (`@wayfind-sdk/adapter-indrz`): venue, routing and search from an INDRZ server over HTTP. Tested against INDRZ backend 3.1.5; see `docs/indrz-staging.md`.

Candidates with no code yet: Spatial Map, Anyplace and OpenIndoorMaps.

## Search

`searchVenue(venue, query, options)` is core's client-side search over occupants, named spaces, POIs and entrances. Text is normalised (accents, case and apostrophes ignored). A label that starts with the query scores 3, a word that does 2, a substring 1 and a category match 0.5. There is no fuzzy matching. An adapter with its own search service can ignore it.
