# Getting started

wayfind-sdk is a monorepo and nothing is published to npm yet (the `@wayfind-sdk` scope is a working name). Until the first release, work from a clone of the repository.

## Install

```
git clone https://github.com/martinkrakowski/wayfind-sdk.git
cd wayfind-sdk
npm ci
npm run check
```

Node 20 or newer is required. Once packages are published, the install will be:

```
npm install @wayfind-sdk/core
npm install @wayfind-sdk/maplibre maplibre-gl   # only if you want a map
```

`@wayfind-sdk/core` has no runtime dependencies and runs in Node, workers and browsers without a DOM.

## Install from tarballs before the first release

Build and pack `core`, `fixtures`, `maplibre` and `react` into `artifacts/` (git-ignored), with a `manifest.json` that records the commit and each tarball's sha256:

```
npm run pack
npm install ./artifacts/wayfind-sdk-core-0.0.0.tgz ./artifacts/wayfind-sdk-fixtures-0.0.0.tgz \
  ./artifacts/wayfind-sdk-maplibre-0.0.0.tgz ./artifacts/wayfind-sdk-react-0.0.0.tgz
```

`npm run pack` refuses a dirty tree unless you pass `--allow-dirty`. Versions stay at `0.0.0` on purpose: the packages depend on each other with `"*"`, which never matches a prerelease. `npm run check:dist` packs, installs the tarballs into a throwaway project and imports them by package name in plain Node.

## Route in Node

Parse a venue, compute a route, print the steps. The venue here is the synthetic Harbour Mall from `@wayfind-sdk/fixtures`; use your own GeoJSON instead (see [venue-format.md](venue-format.md)).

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
```

It prints three steps:

```
Start walking
Turn left at Northlight Optics
Arrive at Tidewater Books
```

`parseVenue` throws a `VenueValidationError` (with an `issues` array) when the data has errors. `routeSync` never throws for a routing problem; it returns `{ ok: false, reason, message }`. See [routing.md](routing.md).

## Show it on a map

`@wayfind-sdk/maplibre` adds the venue to a MapLibre GL JS map that you create and own. This sample needs a browser; it is not run by the test suite, but every call in it is covered by the `@wayfind-sdk/maplibre` tests. See [maplibre.md](maplibre.md).

```ts
import maplibregl from 'maplibre-gl';
import { createLocalRouter, parseVenue } from '@wayfind-sdk/core';
import { harbourMall } from '@wayfind-sdk/fixtures';
import { attachVenue, BLANK_STYLE, createRouteOverlay, fitRoute } from '@wayfind-sdk/maplibre';

const venue = parseVenue(harbourMall);
const [west, south, east, north] = venue.bounds();

const map = new maplibregl.Map({
  container: 'map',
  style: BLANK_STYLE as maplibregl.StyleSpecification,
  bounds: [[west, south], [east, north]],
});

map.on('load', () => {
  const controller = attachVenue(map, venue, { Marker: maplibregl.Marker });
  const overlay = createRouteOverlay(controller);

  const result = createLocalRouter(venue).routeSync({
    origin: 'op-west-entrance',
    destination: 'occ-kelp-home',
  });
  if (result.ok) {
    overlay.setRoute(result.route);
    fitRoute(controller, result.route);
  }
});
```

## React

Placeholder: the React bindings (`@wayfind-sdk/react`) are not documented here yet. See that package's README when it lands.

## Next

- [venue-format.md](venue-format.md): author your own venue.
- [routing.md](routing.md): costs, step-free routes, `via` and `rank`.
- [architecture.md](architecture.md): packages, boundaries and known limits.
