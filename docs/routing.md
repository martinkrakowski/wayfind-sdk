# Routing

`createLocalRouter(venue)` returns a `LocalRouter` that searches the venue's own navigation graph in-process. It implements `RoutingProvider`, the contract any remote adapter implements too.

```ts
import { createLocalRouter, parseVenue } from '@wayfind-sdk/core';

const router = createLocalRouter(parseVenue(venueGeoJson));
const result = router.routeSync({ origin: 'door', destination: 'cafe' });
```

## Endpoints

An endpoint is a feature id or a `VenuePoint` (`{ position, levelId }`).

| Endpoint | Routes to |
|---|---|
| node | itself |
| opening | the node whose `openingId` names it |
| space | the nodes whose `spaceId` names it, or the nodes of the openings that touch it |
| occupant | the nodes of each of its spaces |
| poi | the nodes of its `spaceId`, else the nearest node on its level |
| `VenuePoint` | the nearest node on that level, within 50 m (not the nearest edge) |

When an endpoint maps to several nodes, the cheapest one wins. `ResolvedEndpoint.snapDistanceM` reports how far a point moved.

## Cost model

- Walking an edge costs `lengthM / walkingSpeedMps * costFactor` seconds. The default speed is 1.2 m/s (`wayfind.walkingSpeedMps`).
- A connector costs `costS` seconds per level traversed, however long the walk to it was: stairs 20, escalator 15, elevator 30, ramp 10, unless the connector sets its own.
- The router minimises total time, not distance. `Route.distanceM` and `Route.durationS` are the totals; each `RouteLeg` and `RouteSegment` has its own.
- Ties are broken deterministically, so the same request always gives the same route.

## Step-free routes

`accessible: true` allows only edges with `accessible: true` and connectors with `accessible: true` (elevators and ramps by default). Every returned route reports `stepFree`.

If no step-free route exists but an ordinary one does, the result is `no-accessible-route`, not `no-route`, so a UI can say "this place has no step-free access" instead of "not reachable".

## Connectors

A route that changes level has one `RouteSegment` per contiguous run on a level. A segment that ends at a connector carries `exitVia`: `{ connectorId, type, toLevelId, durationS }`. A connector that spans several levels is one hop. `avoidConnectorTypes: ['escalator']` removes a type from the search; `direction` on a connector (`up`, `down`, `both`) limits which way it can be used.

## `via`

`via` is an ordered list of stops between `origin` and `destination`. A request with one stop returns a `Route` with two legs; each leg has its own `RouteLeg.origin`, `destination` and segments, and `buildManeuvers` works on one leg at a time.

```ts
router.routeSync({ origin: 'op-west-entrance', via: ['occ-copper-kettle'], destination: 'occ-tidewater-books' });
```

A bad stop fails with `endpoint: 'via:0'` (its position in the list). Other labels are `origin` and `destination`.

## `rank`

`router.rank(origin, candidates, options?)` orders the reachable candidates by travel time, then by id, and drops unknown or unreachable ones. Use it for "nearest restroom". `options` takes `accessible` and `avoidConnectorTypes`. `transferS` is the seconds spent on connectors along the chosen path, so walking time at your own pace is `distanceM / yourSpeedMps` and the total becomes `distanceM / yourSpeedMps + transferS`. `levelChanges` counts connector hops; one elevator spanning several levels counts once.

```ts
router.rank('op-west-entrance', ['l1-n5', 'l2-n4']); // [{ target, distanceM, durationS, transferS, levelChanges }, ...]
```

## Instructions

`buildManeuvers(leg, venue, options?)` turns one leg into `depart`, `turn`, `level-change` and `arrive` manoeuvres. `formatManeuver(maneuver, { venue, destinationName, locales, messages })` renders one as English text; pass your own `MessageCatalog` as `messages` to translate. `formatDistance` and `formatDuration` format totals.

## Failure reasons

`routeSync` and `route` never throw for a routing problem. A failure is `{ ok: false, reason, message, endpoint? }`:

| Reason | Meaning |
|---|---|
| `unknown-endpoint` | An id is not in the venue. |
| `endpoint-not-routable` | The feature has no node, or a point has no node within 50 m on its level. |
| `no-route` | The graph does not connect the endpoints (with the given constraints). |
| `no-accessible-route` | A route exists, but not a step-free one. |
| `aborted` | The `AbortSignal` passed to `route` was already aborted. |
| `provider-error` | The provider failed (a remote adapter's network or server error). |

## Writing a remote adapter: the `RoutingProvider` contract

```ts
interface RoutingProvider {
  route(request: RouteRequest, options?: { signal?: AbortSignal }): Promise<RouteResult>;
}
```

An adapter that asks a server for routes implements this one method and:

- resolves, never rejects: map transport and server errors to `{ ok: false, reason: 'provider-error', message }`;
- returns `aborted` when `options.signal` is aborted, before or during the call;
- returns `unknown-endpoint`, `endpoint-not-routable`, `no-route` and `no-accessible-route` with the meanings above, and sets `endpoint` to `origin`, `via:<index>` or `destination` when one endpoint is at fault;
- returns a `Route` in the SDK's own types: positions are `[lng, lat]`, units are in the field names, `levelIds` lists levels in walking order, and each leg's segments hold at least one coordinate;
- honours `accessible` and `avoidConnectorTypes`, or fails rather than ignoring them.

Everything downstream (`buildManeuvers`, the map overlay, the React hooks) accepts any such `Route`.

Placeholder: the adapter conformance suite and the first adapter (`@wayfind-sdk/adapter-indrz`) are being written separately. When they land, link them here.
