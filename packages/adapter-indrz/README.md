# @wayfind-sdk/adapter-indrz

An independent adapter for INDRZ servers: venue data, routing and search over HTTP. Part of [wayfind-sdk](https://github.com/martinkrakowski/wayfind-sdk); not yet published. It is not affiliated with or endorsed by the INDRZ project.

**Tested against INDRZ backend 3.1.5** (commit `3769233`, 2026-05-03) on a private staging server holding the invented Greenfield Commons venue on two levels. `test/live.contract.test.ts` passes against it, and `test/recorded.test.ts` replays responses recorded from it, so CI covers the real response shapes. See [docs/indrz-staging.md](../../docs/indrz-staging.md). Other INDRZ versions and real campus data have not been tried.

## Licence position

The INDRZ backend tested here is under the Fair Core License 1.0 with an Apache-2.0 future licence (`FCL-1.0-ALv2`): source-available, not copyleft, and it forbids a competing commercial use. Older or other versions may differ, so read the licence file of the one you deploy. This package talks to an INDRZ server over HTTP only. It contains no INDRZ source code, schema dumps or copied documentation; field names and URL shapes are written from observation of the API.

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
- **Floor changes**: each route line carries a numeric `network_type`. By default 1 is stairs, 2 elevator, 3 ramp and 5 escalator; set `networkTypeMap` to change that. An unknown value falls back to elevator for an accessible request and stairs otherwise.
- **Step-free routes**: the server's step-free option leaves out stairs only, so a route can still use an escalator. The adapter reports `stepFree: false` for such a route rather than claiming it is step-free.
- **Errors**: `loadVenue` and `search` throw `AdapterError`. `route` never rejects; failures arrive as `{ ok: false, reason }`.

## What the live run showed

Checked against backend 3.1.5. Where an assumption failed, the adapter was changed.

| Assumption | Result |
|---|---|
| Mount point of the buildings, floors and spaces endpoints | Buildings and `buildings/<id>/floors/` held. Spaces do not live under a floor: one list at `space/` holds every space. Fixed: the adapter reads `space/` and keeps the chosen building's spaces. |
| Pagination | Held. Lists are `{ count, next, previous, results }`, 50 a page, and `results` is a FeatureCollection. The `next` link may name another host or port than the one you called; the adapter follows it on the configured origin. |
| CRS of space, POI and route geometry | Held: EPSG:3857, route lines carry a `crs` member. Route lines have a Z value equal to the floor number, which is ignored. |
| Walk-time fields and unit | Held: `route_info.walk_time`, in seconds (distance over about 1.39 m/s). `route_info.route_length` is metres, as text. |
| Route features in travel order | Partly. They are in order, but each line is drawn as stored, so a line walked backwards comes out reversed and joining them end to end zig-zagged. Fixed: lines are turned to meet. |
| Meaning of each `network_type` | 0 indoor, 1 stairs, 2 elevator, 3 ramp, 5 escalator, and 11, 22, 33, 55 for the same without a floor change. Taken from the server's model and carried through unchanged by the API; now the default map. |
| Search hit shape | Failed. A hit is a feature whose `properties.id` is the record id and `properties.src_icon` is `space`, `poi` or `building`. Fixed. A query of three characters or fewer returns an error body, not hits. |
| Point pattern number format | Held, with the format the adapter writes (two decimals, a plain floor for point to point, one decimal in the `xyz=` forms). The northing must not be negative. |
| Field tying a POI to a space | Failed: a POI has no space field, so `spaceId` is never set. A POI record carries `floor_num`, a numeric `category` id (names come from `poi/category/`, now fetched) and a one-point MultiPoint geometry (now read). |
| Auth header and CORS | `Authorization: Token <key>` held, and a request with no token answers 401. The server's CORS middleware allows no origin until configured, so a browser client needs CORS from the deployment (the staging nginx adds it). |

Further differences found and fixed:

- A space next to a bare point does have a URL form (`space=<id>&xyz=...`), so the adapter no longer needs the venue to build one.
- The `reversed=` flag is read as true whatever its value, `reversed=false` included, so the adapter sends it only when true. Before, every space-to-POI route came back POI to space.
- Point-to-point routes end with a feature for the last stretch, and its floor can differ from the destination's (see the staging notes). Prefer space and POI endpoints.

## Fixtures and the live check

`test/fixtures/*.json` is synthetic and `test/fixtures/recorded/` was recorded from the staging server; see the README there. To record real responses from a server whose data you may publish:

```
INDRZ_BASE_URL=https://your-instance INDRZ_TOKEN=... node packages/adapter-indrz/scripts/record-fixtures.mjs
INDRZ_BASE_URL=https://your-instance npx vitest run packages/adapter-indrz/test/live.contract.test.ts
```
