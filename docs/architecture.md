# Architecture

## Packages

```
                 @wayfind-sdk/core        (no runtime dependencies, no DOM)
                ^     ^      ^      ^
                |     |      |      |
 fixtures ------+     |      |      +------ cli
 (CC0 venues)         |      |              (validate, info)
                      |      |
              maplibre (peer maplibre-gl, type-only)      adapter-indrz
                      ^                                    (HTTP, no map code)
                      |
                    react (peers react, react-dom)
                      ^
                 examples/mall
```

| Package | Purpose |
|---|---|
| `@wayfind-sdk/core` | Types, venue parsing and validation, geometry, local router, manoeuvres, formatting. |
| `@wayfind-sdk/fixtures` | The synthetic Harbour Mall venue (data CC0). |
| `@wayfind-sdk/maplibre` | Layers, level control, route overlay, camera helpers. |
| `@wayfind-sdk/react` | Provider, hooks and a map view. Placeholder: documented by that package's README when it lands. |
| `@wayfind-sdk/cli` | `wayfind validate` and `wayfind info`. |
| `@wayfind-sdk/adapter-indrz` | An adapter for INDRZ servers. Placeholder: documented when it lands. |

## Boundary rules

`npm run check:boundaries` enforces them on every package's `src`:

- `core` imports only relative paths and types from `geojson`. It compiles without the DOM lib, so it runs in Node, workers and kiosks.
- `maplibre` imports `maplibre-gl` only as a type. A real map is passed in structurally (`MapLike`, `MarkerConstructor`).
- `fixtures`, `cli` and `adapter-indrz` import neither `maplibre-gl` nor `react`.
- Runtime dependencies are added deliberately: `core` has none, and a new one needs a reason.

The reason is cost: server-side users and other renderers must not pay for a map library or React.

## Size budget

`npm run check:size` bundles `core` and `maplibre` with esbuild (ESM, minified; `maplibre-gl` external, and `core` external for the `maplibre` bundle), gzips the result and fails when it exceeds `scripts/size-budget.json`. Budgets: core 15 kB, maplibre 24 kB (raised from 10 kB as the 3D work landed; the polish brief's own ceiling is 40 kB), and the opt-in `maplibre/floors` entry 12 kB. The floors entry is measured on its own with the code it shares, so it is a ceiling rather than an addition to the main bundle; it is a separate entry so an app that shows one level at a time pays nothing for multi-floor drawing. It prints a table of actual sizes. `npm run check` runs it.

## Data flow

1. GeoJSON goes through `validateVenue` and `parseVenue` into an immutable `Venue`.
2. A `RoutingProvider` (the local router, or an adapter) turns a `RouteRequest` into a `RouteResult`.
3. `buildManeuvers` and `formatManeuver` turn a `RouteLeg` into steps.
4. `maplibre` (or `react`) draws the venue and the route.

## Tests

Unit tests sit beside each package. `packages/core/test/integration/golden-routes.test.ts` runs the real router and `buildManeuvers` on Harbour Mall for a fixed list of requests and compares a compact summary with `__golden__/routes.json`. Regenerate it only on purpose, with `UPDATE_GOLDEN=1 npx vitest run packages/core/test/integration`, and read the diff: the instruction strings are part of the product.

## Known limits of the MVP

- The navigation graph is authored by hand. Nothing generates it from polygons.
- A point endpoint snaps to the nearest node, not the nearest edge.
- Labels are DOM markers with no collision handling.
- No arrows on the route line, no extruded walls, no basemap.
- English instructions only; the message catalogue interface is the extension point.
- No remote routing adapter is shipped in `core`; `RoutingProvider` is the contract for one.
- Nothing is published to npm, and the package scope is a working name.
