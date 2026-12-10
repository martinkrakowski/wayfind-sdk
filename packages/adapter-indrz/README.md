# @wayfind-sdk/adapter-indrz

An independent adapter for INDRZ servers: venue data, routing and search over HTTP. Part of [wayfind-sdk](https://github.com/martinkrakowski/wayfind-sdk); not yet published. It is not affiliated with or endorsed by the INDRZ project.

**Status: unverified.** It was written from the public API surface and tested against synthetic fixtures. It has not been run against a server. Treat it as unverified until `test/live.contract.test.ts` passes on a real instance.

## Licence position

INDRZ is copyleft. This package talks to an INDRZ server over HTTP only. It contains no INDRZ source code, schema dumps or copied documentation; field names and URL shapes are written from observation of the public API surface. Confirm the backend's own licence before you deploy a server alongside this package.

## Use

```ts
import { createIndrzAdapter } from '@wayfind-sdk/adapter-indrz';

const adapter = createIndrzAdapter({
  baseUrl: 'https://maps.example.org', // the adapter appends /api/v1/
  token: 'read-only-token',            // optional; sent as "Authorization: Token <token>"
  buildingId: 1,                       // required when the server holds several buildings
});

const venue = await adapter.loadVenue();
const result = await adapter.route({ origin: 'space:101', destination: 'poi:7', accessible: true });
const hits = await adapter.search('library');
```

A `WayfindAdapter` is a `RoutingProvider`, so it can be passed wherever a router is expected. Anything in a browser is public: use a read-only token, and never log it. The adapter never writes the token into an error message.

### Options

| Option | Meaning |
|---|---|
| `baseUrl` | Server root. Must be http or https. |
| `token` | Optional API token. |
| `buildingId` | Restrict the venue to one building. |
| `venueId`, `venueName` | Override the venue's id and name. |
| `fetch` | A `fetch` implementation. Default `globalThis.fetch`. |
| `networkTypeMap` | INDRZ `network_type` value to connector type (`stairs`, `escalator`, `elevator`, `ramp`). |
| `walkingSpeedMps` | Used when the server gives no walk time. Default 1.2. |
| `routeGeometryCrs` | CRS of route geometry: `EPSG:3857` (default) or `EPSG:4326`. |

## What you get

- **Ids** are prefixed strings: `space:<id>`, `poi:<id>`, `level:<floorNum>`. They are stable only as long as the server's database ids are.
- **The venue** has levels, spaces and points of interest. It has no nodes, edges, connectors, openings or occupants, because INDRZ routes on the server. `rank`, offline routing and `avoidConnectorTypes` are unavailable through this adapter, and `avoidConnectorTypes` is ignored.
- **Space categories** are all `other`. Original fields are kept under `ext.indrz`.
- **Routes** come back as geometry per floor. Use core's `buildManeuvers` for steps.
- **Floor changes**: INDRZ does not say which connector a floor change uses, so "stairs" or "elevator" is a default (elevator for an accessible request, stairs otherwise) unless you set `networkTypeMap`.
- **Errors**: `loadVenue` and `search` throw `AdapterError`. `route` never rejects; failures arrive as `{ ok: false, reason }`.

## Assumptions to verify against a live instance

Each is isolated behind one function or option, so a correction is a one-file change.

- The mount point of the buildings, floors and spaces endpoints under `/api/v1/`.
- Whether list endpoints are paginated. The client handles a bare array, a FeatureCollection and `{ count, next, results }`, and follows `next` on the configured origin only.
- The CRS of space, POI and route geometry. Coordinates beyond the degree range are read as EPSG:3857; route output follows `routeGeometryCrs`.
- The names and units of the walk-time fields in a route response (`walk_time`, `route_time`; assumed seconds).
- Whether route features arrive in travel order.
- The meaning of each `network_type` value.
- The shape of a search hit (`poi_id`, `space_id`, or `id` with a `type`).
- The number format the point patterns accept. The source appears to need a decimal point in coordinates and no negative northing. The point-to-point form here writes the floor as a plain number; the `xyz=` forms write one decimal.
- The field that ties a POI to a space (`space_id`).
- The auth header format (`Token <token>` is the Django REST Framework default), and CORS behaviour for browser clients.

## Fixtures and the live check

`test/fixtures/` is synthetic; see its README. To record real responses from a server whose data you may publish:

```
INDRZ_BASE_URL=https://your-instance INDRZ_TOKEN=... node packages/adapter-indrz/scripts/record-fixtures.mjs
INDRZ_BASE_URL=https://your-instance npx vitest run packages/adapter-indrz/test/live.contract.test.ts
```
