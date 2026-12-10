# Changelog

All notable changes to this project are recorded here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/). Nothing has been published yet.

## Unreleased

### Added

- `localToLngLat` takes an optional `bearingDeg` that turns the local grid clockwise. The Greenfield Commons fixture is now georeferenced on open land at Downsview, Toronto (`GREENFIELD_COMMONS_ORIGIN`, `GREENFIELD_COMMONS_BEARING`) instead of mid-ocean, so the street-map underlay has real surroundings. Feature ids are unchanged.
- `@wayfind-sdk/maplibre/basemap` (opt-in, off by default): an OpenFreeMap street-map underlay restyled muted, with an optional zoom fade, mandatory attribution (`basemapMapOptions`) and `basemapTheme`. The example app has a switch (`?basemap=1`).
- `@wayfind-sdk/maplibre/three` (experimental, opt-in): a three.js custom layer sharing the map's depth buffer, with a route tube (walked/remaining split by one uniform) and sloped escalator ramps. `three` is an optional peer dependency; no other entry imports it, and `npm run check:size` fails if one does.
- Monorepo scaffold with guard rails: forbidden-names and package-boundary checks, CI.
- `@wayfind-sdk/core`: venue types, validation and parsing, geometry, localisation, a local router with `via`, step-free and `rank`, manoeuvres and English instruction text.
- `@wayfind-sdk/fixtures`: the synthetic Harbour Mall venue (CC0).
- `@wayfind-sdk/maplibre`: venue layers, theme, level controller, route overlay and camera helpers.
- `@wayfind-sdk/cli`: `wayfind validate` and `wayfind info`.
- Golden integration tests for routes and instructions on Harbour Mall.
- A gzip size budget check for the core and maplibre bundles (`npm run check:size`).
- `@wayfind-sdk/maplibre`: theme tokens (`WayfindTheme`, light, dark and high-contrast themes, `createTheme`, `themeFromCssVariables`, `validateTheme`), 3D cartography (`cartography` option: extruded, lit, outlined blocks with contact shadows, level-of-detail bands), `setTheme` without a style reload, `layerOrder()`, `controller.ready`, `cartographyMapOptions()`.
- `@wayfind-sdk/react`: `cartography` and `wayfindTheme` props on `VenueMapView`.
- Example: map theme selector, `?venue=greenfield`, and a deterministic scene harness (`?harness=1&scene=G02&theme=dark`).
- Visual tests: Playwright goldens generated and compared only inside a pinned amd64 container (`npm run test:visual:docker`, `test:visual:update`), plus numeric colour assertions that also run locally (`npm run test:visual`).
- `@wayfind-sdk/maplibre`: symbol labels (`cartography` with `labels`): unit names at the pole of inaccessibility, fitted to the unit's on-screen width, lifted onto roofs, with 13 original vector icons, `setPinnedLabels`, `setLabelScale`, `setHere`, HTML markers with rank, occlusion fading and flat-on-floor placement, `markers.css`, and the bundled Inter latin 600 face (SIL OFL 1.1) as `fonts/wayfind-sans.woff2`. `@wayfind-sdk/react`: `<Marker>`.
- Documentation: venue format, getting started, routing, MapLibre and architecture.
- Performance (P8): `@wayfind-sdk/maplibre/quality` (opt-in entry): `createQuality(controller, 'auto' | 'high' | 'balanced' | 'low')` with a frame-time governor, `qualityMapOptions`, WebGL context-loss recovery (`watchContextLoss`), three level-of-detail bands (zoom 17 and 18.5), and build-time render geometry (`@wayfind-sdk/core/render-geometry`, `wayfind build-venue`). Perf scripts: `npm run perf:tour`, `perf:first-render`, `perf:geometry`. Measurements: `docs/perf/`.
- `@wayfind-sdk/maplibre`: `createRouteController`, depth-correct route rendering for the 3D cartography (under the blocks with an x-ray copy, walked and remaining colours with smooth progress, chevrons, rounded corners, optional sheen, lowered blocks while navigating), and harness scenes G12 to G17.
- `@wayfind-sdk/maplibre/floors` (opt-in entry): `createFloorController` for multi-floor viewing. Floor switches change only layer-level opacity and translate (no filter change, so no re-layout), the level below shows as a ghost through atrium voids, connectors are 3D forms (elevator shafts, solid stairs, floating escalator slabs) with icons, and `setFloorMode('stacked')` lifts every level by `floorSpacing` with the route drawn as ribbon extrusions. `RouteController.onChange` and `getRoutes`, `VenueMapController.useLevelLayers`, floor-change markers on the route, and `FloorPicker` in `@wayfind-sdk/react`. Harness scenes G18 to G20.
- `@wayfind-sdk/maplibre`: interaction states and map accessibility. `select`, `setFocusedUnit`, `setDisabled`, `getUnitsInView`, `announce`, `select` and `hover` events and the `interactive`, `selectOnClick`, `messages`, `ariaLabel` and `reducedMotion` options. Selected units lift 0.6 m over 180 ms; hover colours the roof only and only for fine pointers; a thin ring marks keyboard focus; disabled units take the disabled colour; touch picking has a 10 px tolerance. A polite `<output>` live region announces selection, floor and route-step changes; Page Up, Page Down, Escape and Enter are added to MapLibre's own keys. All of it lives in the new `@wayfind-sdk/maplibre/interaction` entry (`createInteraction`, `DEFAULT_MESSAGES`), which `VenueMapView` passes for you. `markers.css` gains a focus outline, 24 px minimum marker size and forced-colours rules. `@wayfind-sdk/react`: `MapUnitList`, `MapControls`, `onSelect`. Harness scenes G09 to G11 and G25, `npm run test:a11y` (axe and a keyboard-only run).

### Changed

- Level-of-detail bands are now zoom 17 (blocks, contact shadows, amenity icons, unit labels) and 18.5 (rim caps); they were 16, 17.5 and 18.

### Fixed

- A theme switch redrew the route's direction pattern on a canvas that was read back from the GPU, which blocked for 50 to 600 ms while the map was drawing. The canvas is now read back in software.
