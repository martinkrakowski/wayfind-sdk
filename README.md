# wayfind-sdk

An open-source TypeScript SDK for indoor wayfinding. It takes a venue as one GeoJSON file, routes across floors and step-free, writes turn-by-turn instructions, and draws the venue and route with MapLibre GL JS, with no backend required.

> Status: early development. Nothing is published to npm yet, and the `@wayfind-sdk` scope is a working name. The design briefs are in `docs/briefs/`.

## Install

Work from a clone until the first release (Node 20 or newer):

```
git clone https://github.com/martinkrakowski/wayfind-sdk.git
cd wayfind-sdk
npm ci
npm run check   # lint, typecheck, test, build, size budget, forbidden-names and boundary checks
```

After publishing: `npm install @wayfind-sdk/core`, plus `@wayfind-sdk/maplibre` and `maplibre-gl` for a map.

## Quickstart

```ts
import { buildManeuvers, createLocalRouter, formatManeuver, parseVenue } from '@wayfind-sdk/core';
import { harbourMall } from '@wayfind-sdk/fixtures';

const venue = parseVenue(harbourMall);
const router = createLocalRouter(venue);

const result = router.routeSync({ origin: 'op-west-entrance', destination: 'occ-tidewater-books' });
if (!result.ok) throw new Error(result.message);

for (const leg of result.route.legs) {
  for (const maneuver of buildManeuvers(leg, venue)) {
    console.log(formatManeuver(maneuver, { venue, destinationName: 'Tidewater Books' }));
  }
}
// Start walking
// Turn left at Northlight Optics
// Arrive at Tidewater Books
```

The map version is in [docs/getting-started.md](docs/getting-started.md).

## The venue format

A venue is one GeoJSON `FeatureCollection` with a `wayfind` member and features of eight kinds: `level`, `space`, `opening`, `occupant`, `poi`, `node`, `edge` (the hand-authored navigation graph) and `connector` (stairs, escalators, elevators and ramps between levels). Positions are `[lng, lat]`; units are in field names (`distanceM`, `durationS`, `bearingDeg`). `parseVenue` validates and applies defaults; `wayfind validate venue.json` does the same from the command line. Every property, default and validation code is in [docs/venue-format.md](docs/venue-format.md).

## API

| Need | Call | Package |
|---|---|---|
| Check a venue | `validateVenue(json)` returns a report; `parseVenue(json)` returns a `Venue` or throws | core |
| Look things up | `venue.level(id)`, `space(id)`, `occupantsOfSpace(id)`, `pointOf(id)`, `bounds(levelId?)` | core |
| Route | `createLocalRouter(venue).routeSync(request)` or `await route(request)`; options `via`, `accessible`, `avoidConnectorTypes` | core |
| Rank places | `router.rank(origin, candidates)` | core |
| Instructions | `buildManeuvers(leg, venue)`, `formatManeuver(m, options)`, `formatDistance`, `formatDuration` | core |
| Plug in a server | implement `RoutingProvider` | core |
| Draw the venue | `attachVenue(map, venue, { Marker })` returns a controller (levels, markers, clicks, labels) | maplibre |
| Draw a route | `createRouteOverlay(controller)`, `fitRoute`, `fitFeatures`, `focusManeuver` | maplibre |
| React | Placeholder: bindings in `@wayfind-sdk/react`, documented in its README when they land | react |
| Adapters | Placeholder: `@wayfind-sdk/adapter-indrz`, documented when it lands | adapter-indrz |

Routing is explained in [docs/routing.md](docs/routing.md), the map in [docs/maplibre.md](docs/maplibre.md), and the package layout and known limits in [docs/architecture.md](docs/architecture.md). See [CHANGELOG.md](CHANGELOG.md) for changes.

## Packages

npm workspaces monorepo (Node 20 or newer). Nothing is published yet.

| Package | Purpose |
|---|---|
| `@wayfind-sdk/core` | Types, venue parsing and validation, geometry, local router, manoeuvres, adapter interface. No runtime dependencies. |
| `@wayfind-sdk/fixtures` | Synthetic venues (CC0). |
| `@wayfind-sdk/maplibre` | MapLibre GL JS layers, level control, route overlay, camera. |
| `@wayfind-sdk/react` | React provider, hooks and map view. |
| `@wayfind-sdk/cli` | `wayfind validate` and `wayfind info`. |
| `@wayfind-sdk/adapter-indrz` | An independent adapter for INDRZ servers. |

```
npm ci
npm run check   # lint, typecheck, test, build, forbidden-names and boundary checks
```

See [CONTRIBUTING.md](CONTRIBUTING.md).

## Backends and related projects

wayfind-sdk is built against **[INDRZ](https://github.com/indrz/indrz-be)** as its reference backend: a self-hosted indoor wayfinding platform (Django, PostGIS and pgRouting) with multi-floor, room-to-room and accessible routing. Its first data and routing adapter targets the INDRZ REST API.

The core is backend-agnostic: venue data and routing sit behind an adapter interface. INDRZ is the reference adapter, not a requirement. The goal is for the SDK to work with any of the open-source tools below, and with a zero-backend mode that routes on the client over the SDK's own GeoJSON venue format.

| Project | License | Key strengths | Notes / maturity |
|---|---|---|---|
| [INDRZ](https://github.com/indrz/indrz-be) | Copyleft (GPL-3.0 per its docs; confirm the backend licence) | Full indoor wayfinding platform; room-to-room routing (including accessibility); multi-floor; search; Django + PostGIS/pgRouting backend, Vue frontend | Mature for campuses and universities. Self-hostable. Repos: `indrz/indrz-be`, `indrz/indrz-fe`. **Reference backend.** |
| [Spatial Map](https://spatialmap.io/open-source) | MIT | Self-hosted indoor maps and 3D digital twins; PDF/DWG floor-plan import; multi-floor; live sensor and RFID overlays; browser-based | Modern option for facilities. Docker Compose deployment. |
| [Anyplace](https://github.com/dmsl/anyplace) | MIT | Indoor localization (Wi-Fi fingerprinting + IMU), navigation and search; server and clients | Established academic project (University of Cyprus). Suited to positioning. |
| [OpenIndoorMaps](https://github.com/openindoormaps/openindoormaps) | Apache-2.0 | Self-hostable web indoor navigation; multi-floor; POI search; OSM/MapLibre-based | Early stage (pre-alpha/demo). Lightweight and customizable. |

Descriptions summarise each project's own materials; check them for current status.

**Licensing.** wayfind-sdk is MIT. It talks to INDRZ only over its HTTP API and includes no INDRZ code, so the copyleft terms of INDRZ apply to an INDRZ server you run, not to applications built with this SDK. If you modify and host INDRZ, its license applies to that work.

## License

MIT. The synthetic venue data in `@wayfind-sdk/fixtures` is CC0 (see `packages/fixtures/LICENSE-DATA`).
