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

## Camera helpers

| Function | Use |
|---|---|
| `routeBounds(route, levelId?)` | Bounds of the route on a level, or of all of it. |
| `fitRoute(controller, route, options?)` | Fit the current level's part of the route. |
| `fitFeatures(controller, ids, options?)` | Fit spaces, openings or occupants on the current level. |
| `focusManeuver(controller, maneuvers, index, options?)` | Switch to the manoeuvre's level and frame it (`mode: 'heads-up'`) or ease in close (`mode: 'walking'`). |

`CameraOptions` takes `padding`, `bearingDeg`, `pitchDeg`, `maxZoom`, `durationMs` and `reducedMotion`. By default the animation is skipped when the user prefers reduced motion.
