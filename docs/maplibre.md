# MapLibre

`@wayfind-sdk/maplibre` draws a venue on a MapLibre GL JS map. `maplibre-gl` is a peer dependency, imported by this package only as a type: you pass in the pieces it needs (`Marker`), so the package never loads the library itself.

## Who owns the map

You do. The SDK never creates or destroys a map.

- Create the map yourself and call `attachVenue(map, venue, { Marker })` after its `load` event.
- Call `controller.destroy()` before removing the map. It removes the SDK's listeners, markers, layers and sources.
- Any object shaped like `MapLike` works, which is how the tests run without a browser (`@wayfind-sdk/maplibre/testing` exports `FakeMap` and `FakeMarker`).

`BLANK_STYLE` is a white-background style for venues with no basemap. Cast it with `as maplibregl.StyleSpecification`.

## Source and layer IDs

| ID | What |
|---|---|
| `wayfind-levels` | GeoJSON source: level outlines |
| `wayfind-spaces` | GeoJSON source: spaces, with feature state for `selected`, `hover` and `color` |
| `wayfind-level-fill`, `wayfind-space-fill`, `wayfind-space-outline` | The venue layers (`LAYER_IDS`) |
| `wayfind-route` | GeoJSON source: the route overlay (`ROUTE_SOURCE_ID`) |
| `wayfind-route-casing`, `wayfind-route-line`, `wayfind-route-walked`, `wayfind-route-points` | The route layers (`ROUTE_LAYER_IDS`) |

Use these constants to insert your own layers before or after ours, or to query features. Every layer is filtered to the current level.

## Theming

Pass `theme` as a `Partial<VenueTheme>`; it is merged over `defaultTheme`, and `spaceFill` is merged key by key.

```ts
attachVenue(map, venue, {
  Marker: maplibregl.Marker,
  theme: { routeColor: '#d81b60', spaceFill: { unit: '#ffe0b2' } },
});
```

`setSpaceState(spaceId, { selected, hover, color })` colours single spaces; `null` clears it.

`hover` is `true` by default. Pass `false` for no hover, or a predicate `(space) => boolean` to highlight, and show the pointer cursor over, only the spaces it accepts; the first accepted space under the pointer wins. Clicks still report every space under the pointer. In React, pass `hover`, `labelMinZoom` and `labelLocales` through `VenueMapView`'s `attachOptions`; they are read when the venue is attached.

## 3D cartography and themes

Pass `cartography: true` (or `{ theme }`) to draw the venue as lit, extruded blocks instead of flat fills. Create the map with `cartographyMapOptions()` spread into its options, which turns on antialiasing and raises the pitch limit to 75.

```ts
const map = new maplibregl.Map({ container, style: BLANK_STYLE, ...cartographyMapOptions() });
const controller = attachVenue(map, venue, { Marker: maplibregl.Marker, cartography: { theme: 'auto' } });
await controller.ready;           // first idle, the default level is drawn
controller.setTheme('dark');      // paint properties and the root light; the style is not reloaded
```

- Themes are `WayfindTheme` objects (`lightTheme`, `darkTheme`, `highContrastTheme`), or the names `light`, `dark`, `high-contrast` and `auto` (follows `prefers-contrast`, then `prefers-color-scheme`). `createTheme(base, overrides)` deep-merges; `themeFromCssVariables(element)` reads `--wf-*` custom properties. No colour, height or duration is read from anywhere but the theme.
- `validateTheme(theme)` returns the quality-bar violations that can be computed from tokens: label contrast (C6), non-text contrast (C7), the category lightness band, colour difference and colour-vision simulation (C8).
- Units and restrooms are blocks (3 m and 2.4 m by default); walkways and parking lie flat. Each block is two extrusions: a wall over the full footprint and a roof inset by `rimWidth`, so the exposed wall top is a real outline. Below `lod.rimMinZoom` the roof covers the whole footprint, below `lod.blockMinZoom` blocks are flat footprints.
- `controller.theme` (the flat colours the route overlay reads) follows the active theme, and the route overlay re-colours on `themechange`. The route still draws above the blocks; P2 moves it into the `route-under` slot.
- Layer ids start with `wf-`. `layerOrder()` in `style/order.ts` is the one place that decides their order and names the slots later work fills.
- Labels are still DOM markers in this release, coloured through `--wf-label-text` and `--wf-label-halo`.
- Roofs are lit, not just coloured: the renderer adds about 7 levels of light to a roof. Each theme carries `light.roofCompensation`, subtracted from every roof channel so the rendered roof lands on its token. See `docs/briefs/polish-3d-spike.md`.

## Performance: quality tiers, level of detail, build-time geometry

**Quality** (opt-in entry `@wayfind-sdk/maplibre/quality`, so the main entry stays small). `createQuality(controller, 'auto')` returns `{ tier, dispose() }`; the option is `'auto'`, `'high'`, `'balanced'` or `'low'`, and without the call nothing changes. Create the map with `qualityMapOptions(option)` instead of `cartographyMapOptions()`: MSAA is fixed when the WebGL context is created, so only the map's constructor can turn it off, and the pixel ratio starts at the tier's cap.

| | high | balanced | low |
|---|---|---|---|
| MSAA | on | on | off |
| Pixel ratio cap | 2 | 1.5 | 1 |
| Rim caps | on | on | off |
| Drop shadow (the contact shadow stays on) | on | on | off |
| Ghost floors | on | on | off |
| Route glow | on | on | off |
| Route sheen | on | off | off |
| Marker occlusion checks | on | on | off |

`auto` starts from device hints (`navigator.deviceMemory`, `hardwareConcurrency`, a dense touch screen) and then watches the frame time while the camera moves. When the 95th percentile of a 60-frame window is over 22 ms it lowers the pixel ratio by 0.25 (never below 1), then drops to the next tier. It gives resolution back only after four calm windows and only when the frame time it predicts at the higher ratio still fits, so it does not oscillate; it never raises the tier. `createQuality(controller, option, { onChange })` reports each change and `controller.getQualityTier()` returns the tier in force.

**Level of detail.** Three zoom bands, defined once in `style/lod.ts` and applied to every layer: below 17 the floor, flat fills, block footprints and pinned labels; from 17 blocks without rims, contact shadows, unit labels that fit and amenity icons; from 18.5 everything, rim caps included.

**Build-time geometry.** `wayfind build-venue <in> <out>` (the CLI package) validates a venue and writes it with a `renderGeometry` member: footprints simplified to 2 cm (collinear vertices removed, near-coincident vertices snapped, vertices shared by two spaces kept so shared walls stay shared) and the rim-inset roofs. `attachVenue` uses the member when it matches the venue's spaces exactly and the theme's rim width, and derives at runtime otherwise, so a venue file with or without it draws the same. The code is in `@wayfind-sdk/core/render-geometry`.

**WebGL context loss.** `createQuality` cancels the loss event so the browser may restore the context, repaints on restore and puts the quality settings back. `watchContextLoss(map, onRestored)` does the same for a map you manage yourself.

## Levels

One level is shown at a time. `controller.getLevel()` and `setLevel(levelId)` read and change it; `initialLevelId` sets the first one (default: the venue's default level). `controller.on('levelchange', ({ levelId, previous }) => ...)` fires on a change, and returns a function that unsubscribes. The package ships no level switcher: build one from `venue.levels` (`shortName` is meant for its buttons).

## Clicks

`controller.on('click', ({ point, spaces, occupants }) => ...)` reports the clicked position and the spaces and occupants under it on the current level.

## Markers

`controller.addMarker({ at, element, anchor, allLevels })` places your own DOM element at a `VenuePoint`. It is shown only while its level is current, unless `allLevels` is true. The returned handle has `setPoint(at)` and `remove()`.

## Labels are DOM elements

Labels are not a map layer. With `labels: true`, each unit and restroom on the current level gets a `div.wayfind-label` marker holding the occupant's name (or the space's), shown from zoom 17 (`labelMinZoom`). There is no collision handling: crowded venues will overlap labels. Style them with CSS on `.wayfind-label`, localise them with `labelLocales`, or pass a function as `labels` to supply the text (return `undefined` to skip a space).

## Route overlay

```ts
const overlay = createRouteOverlay(controller, { showTransfers: true, showDestination: true });
overlay.setRoute(route);   // draws the part on the current level, follows level changes
overlay.setProgress(30);   // metres walked: the part behind you turns to routeWalkedColor
overlay.setRoute(null);    // clears it
overlay.destroy();         // removes the layers and source
```

Transfer markers appear where the route leaves a level; the destination marker where it ends.

## Route rendering in 3D

With the `cartography` option, `createRouteController` draws the route as part of the scene instead of an overlay on top of it.

```ts
const route3d = createRouteController(controller);
route3d.showRoute(route, { progress: 0, showChevrons: true, sheen: false });
route3d.setRouteProgress(0.4);              // animates; { animate: false } jumps
route3d.setRouteProgressToStep(2);          // the start of the third manoeuvre
route3d.clearRoute();                       // also restores the block height
route3d.destroy();
```

- The line lies on the floor in `slot:route-under`, below the wall layers, so a block in front of it hides it. A copy in `slot:route-over` at `theme.opacity.xray` keeps a hidden stretch traceable. Layer ids are `wf-route-*` (`ROUTE_3D_LAYER_IDS`).
- Progress is one `line-gradient` update per frame on the segment that holds the boundary; segments before it are drawn in the walked colour. Geometry is rebuilt only when the boundary crosses into another segment. Chevrons and the x-ray copy cover the remaining part only and are re-sliced once when the animation ends.
- An array of routes is drawn as one route with one progress value.
- While a route is shown, blocks are lowered to `elevation.navUnitHeight` (a few steps a second, because block heights are data-driven and each step re-lays the layers out) and restored on `clearRoute`.
- The sheen is a moving highlight, off by default, capped at 30 updates a second, and always off under reduced motion.

## Camera helpers

| Function | Use |
|---|---|
| `routeBounds(route, levelId?)` | Bounds of the route on a level, or of all of it. |
| `fitRoute(controller, route, options?)` | Fit the current level's part of the route. |
| `fitFeatures(controller, ids, options?)` | Fit spaces, openings or occupants on the current level. |
| `focusManeuver(controller, maneuvers, index, options?)` | Switch to the manoeuvre's level and frame it (`mode: 'heads-up'`) or ease in close (`mode: 'walking'`). |

`CameraOptions` takes `padding`, `bearingDeg`, `pitchDeg`, `maxZoom`, `durationMs` and `reducedMotion`. By default the animation is skipped when the user prefers reduced motion.

## Labels, icons and markers

With `cartography: true` and `labels: true`, unit names are drawn as map symbols at each unit's pole of inaccessibility, lifted onto the roof, and shown only once the unit is wide enough on screen to hold the name (never below 12 CSS px). Amenities (restrooms, parking, connectors, entrances, information, ATM, first aid, baby care, exit) get icons.

| Call | Use |
|---|---|
| `setPinnedLabels(spaceIds)` | Always show these spaces' names, at any zoom. |
| `setLabelScale(n)` | Scale label text and icons (a positive number). |
| `setHere(point, { label? })` | The pulsing "you are here" marker, flat on the floor. |
| `addMarker({ at, element, rank?, flat?, label? })` | HTML marker. `rank` is `always`, `high` or `normal`; markers behind a block fade to 40%. |

Symbol labels need a font: put `labelFontFaces(url)` in the style as `"font-faces"`, with `url` pointing at the packaged `fonts/wayfind-sans.woff2`. Import `@wayfind-sdk/maplibre/markers.css` for marker styles. React users get `<Marker>`.

Provenance: the icon paths in `src/icons/paths.ts` are original drawings made for this project (no third-party artwork). The font is Inter, latin 600 subset, under the SIL Open Font License 1.1 (`fonts/LICENSE-FONT.txt`).

## Street-map underlay (optional)

`@wayfind-sdk/maplibre/basemap` draws the venue over an [OpenFreeMap](https://openfreemap.org) street map (OpenMapTiles data from OpenStreetMap; no API key), restyled in low-contrast greys. It is a separate entry so the main bundle stays within its budget, and it is off unless you use it: the default `BLANK_STYLE` requests no tiles.

```ts
import { basemapMapOptions, basemapTheme } from '@wayfind-sdk/maplibre/basemap';
import { attachVenue, labelFontFaces, lightTheme } from '@wayfind-sdk/maplibre';

const { style, attributionControl } = basemapMapOptions({ fontUrl, fade: { fromZoom: 19 } });
const map = new maplibregl.Map({ container, style, attributionControl, ...cartographyMapOptions() });
attachVenue(map, venue, { Marker, cartography: { theme: basemapTheme(lightTheme) } });
```

| Export | What |
|---|---|
| `basemapStyle(options)` | A MapLibre style: the underlay only. Venue layers are added above it by `attachVenue`. |
| `basemapMapOptions(options)` | `{ style, attributionControl }`. The control shows the attribution and cannot be switched off by this call. |
| `basemapTheme(theme)` | The theme with a transparent cartography background, so the street map shows through. |
| `basemapLayers(options)` | The sources and layers, to compose your own style. |
| `BASEMAP_ATTRIBUTION` | OpenFreeMap, (c) OpenMapTiles, (c) OpenStreetMap contributors. |

Options: `tone` (`light` or `dark`), `opacity`, `fade: { fromZoom, toZoom? }` (the basemap fades out and the background blends to `venueBackground`, so indoor detail dominates), `fontUrl` (merged as `font-faces`), `tilesUrl` (a self-hosted TileJSON). The attribution is on the tile source and in `basemapMapOptions`; do not pass `attributionControl: false` on a basemap map, because the licences require it to be visible.

The venue must be georeferenced on real land to be meaningful; a venue anchored at sea shows an empty street map. The invented Greenfield Commons fixture is placed on open land at Downsview, Toronto for this reason, and `localToLngLat` takes an optional bearing so a venue can be turned to fit its site. Tiles load from the network, so visual tests keep the underlay off. The example app turns it on with `?basemap=1` or its "Street map underlay" switch.

## Multi-floor: ghosting, connectors, transition, stacked view

Import from `@wayfind-sdk/maplibre/floors`. It is a separate entry so the main bundle stays within its budget.

```ts
import { createFloorController } from '@wayfind-sdk/maplibre/floors';

const controller = attachVenue(map, venue, { Marker: maplibregl.Marker, cartography: true });
const route = createRouteController(controller);
const floors = createFloorController(controller, { floorMode: 'single' });
floors.attachRoute(route); // floor-change markers, and the ribbon in the stacked view

await floors.setFloor('level-l2'); // 280 ms: opacity cross-fade and a small slide
await floors.setFloorMode('stacked');
floors.on('floorchange', ({ floorId, previous }) => {});
```

Create it after `attachVenue` and destroy it before the controller. From then on `controller.setLevel(id)` is the same as `floors.setFloor(id)`, so existing level pickers animate.

- **Per-level layer groups.** Every level gets its own copy of the cartography layers, ids like `wf-unit-wall~level-l1`, with a fixed filter. A switch changes only layer-level opacity (`fill-layer-opacity`, `line-layer-opacity`, `fill-extrusion-opacity`) and translate, which MapLibre applies without re-laying out the source. The single-level layers stay in the style, hidden, as ordering anchors, and `controller.useLevelLayers` points pointer hits and marker occlusion at the active level's copies.
- **Direction.** Going up, the incoming level rises into place and the outgoing one drifts down as it fades; going down is the mirror. Under reduced motion the switch is an opacity fade of at most `duration.reducedFade` (150 ms) and nothing slides. Motion follows `motion: 'auto' | 'full' | 'reduced'`, like the camera.
- **Ghosting.** The level below is drawn as a flat, faint fill (`color.ghost`, `opacity.ghostBelow`) under the active level, so it shows through the active level's voids. `ghostAbove: true` outlines the level above. Ghost layers carry no labels and are never in the hit list. Turn the ghost off with `ghostFloors: false`.
- **Connectors.** An elevator is a shaft prism, stairs are solid steps, an escalator is a run of thin floating slabs, so the three read apart without colour; each has its icon from the amenity family. In the stacked view a connector reaches up to the next level's floor, so a pair on adjacent floors forms one column or one continuous run.
- **Stacked view.** `setFloorMode('stacked')` lifts level `i` by `i x elevation.floorSpacing` metres, draws floors as slabs, dims inactive levels to `opacity.stackedInactive`, raises the active level's labels to its floor and sets the camera centre elevation (`setCenterElevation`, `setCenterClampedToGround(false)`). Flat fills (corridors, contact shadows) cannot be raised, so the stacked view hides them and shows the slab colour instead. HTML markers have no altitude in MapLibre: pass `altitude: floors.getAltitude(levelId)` to `addMarker`. Changing mode rebuilds the heights once, so it re-lays out the source one time; switching floors never does.
- **Route.** MapLibre cannot raise a line, so in the stacked view the route layers are hidden and the route is drawn as thin extruded ribbons (walked and remaining in their own colours, a column and a bridge where it changes level). The ribbon follows the route's progress when it settles, not on every animation frame. Floor-change markers sit at each connector on the route, name the mode and the level it leads to, and call `setFloor` when activated.
- **State.** Selection and hover are feature state on shared sources, the route is filtered by the controller's level, and camera padding is untouched, so all three survive a floor or mode change.

`@wayfind-sdk/react` has `<FloorPicker levels value onChange />`, an unstyled group of toggle buttons with arrow-key movement.

## Interaction states and accessibility

Selection, keyboard focus, disabled units, announcements and the extra keys live in their own entry point, so the main entry stays small. Pass `createInteraction` to `attachVenue`; `VenueMapView` does it for you.

```ts
import { createInteraction } from '@wayfind-sdk/maplibre/interaction';

const controller = attachVenue(map, venue, {
  Marker: maplibregl.Marker,
  cartography: true,
  interaction: createInteraction,
  selectOnClick: true, // a click selects; off by default, a click then only reports
  messages: { selected: '{name} sélectionné' }, // any sentence can be replaced
  ariaLabel: 'Plan du centre', // default: "<venue name> map"
});
controller.on('select', ({ unitId }) => console.log(unitId));
controller.select('sp-oakmere-optical');
```

Without `interaction`, `select`, `setFocusedUnit`, `setDisabled` and `getUnitsInView` throw and `announce` does nothing.

- **States.** A selected unit takes the selected roof and wall colours and lifts by `theme.interaction.liftM` over `liftMs` (instantly under reduced motion). Hover colours the roof only, and only for a fine pointer that can hover. A focused unit gets a thin ring at roof height in `theme.color.unit.focusRing`, which the theme check holds to 3:1. A disabled unit takes the disabled colour and cannot be hovered or selected. Selection is never colour alone: it lifts and its wall changes too.
- **Touch.** When the exact point hits nothing, a coarse pointer queries a 10 px box around it.
- **Keys.** MapLibre handles the arrows (pan), plus and minus (zoom) and Shift with the arrows (rotate and pitch). The SDK adds Page Up and Page Down (floor up and down), Escape (clear the selection) and Enter or Space (select the focused unit). They work from the canvas and from controls mounted inside the map.
- **Announcements.** A polite `<output>` inside the map says "X selected", "Selection cleared", "Showing <floor>" and, from `CameraDirector.frameStep`, "Step n of m: <instruction>".
- **React.** `<MapUnitList />` is the text equivalent of the map: the named units in view on the floor, as buttons. Focusing one rings it on the map and pans to it; pressing it selects it. It is visually hidden until a button has keyboard focus (needs `markers.css`) unless `visible` is set. `<MapControls />` renders unstyled zoom, rotate, tilt and recentre buttons for people who cannot pinch. `onSelect` on `VenueMapView` reports selection.
- **Themes.** `theme: 'auto'` picks the high-contrast theme under `prefers-contrast: more`; the choice is made when the theme is resolved, not live. `markers.css` has `forced-colors` rules so markers keep their shapes.

## Optional three.js layer (experimental)

```ts
import { enableThree } from '@wayfind-sdk/maplibre/three';

const three = enableThree(map, { route: true, connectors: true });
three.setRoute(route, { progress: 0.4, offsetOf });   // a rounded tube; walked and remaining colours come from the theme
three.setProgress(0.6);                               // one uniform write, no geometry rebuilt
three.setConnectors(venue, { stacked: true });         // escalators as sloped ramps
three.dispose();                                       // removes the layer and shows the native layers again
```

- **Opt-in by construction.** The entry lives at `@wayfind-sdk/maplibre/three` and `three` is an optional peer dependency of it alone. No other entry imports it, and `npm run check:size` fails if one bundles `src/three` or imports `three`. Hosts that never import this entry add zero bytes.
- **Depth.** The layer is a custom layer in `3d` rendering mode, so it shares the map's depth buffer and blocks in front of the tube hide it. It repaints only when the content changes, so an idle map stays idle.
- **What it replaces.** While it draws, the native route layers and connector forms are hidden; `dispose` and `clearRoute` show them again. Both are set through `visibility`, so do not toggle those layers yourself while it is on.
- **Limits.** Progress is a fraction of the tube's length, which follows the drawn polyline and, across a floor change, the straight line between levels. No models or textures are loaded; everything is generated geometry. Visual goldens and a frame-time comparison are not recorded yet (`docs/perf/2026-12-10-p9.md`).
