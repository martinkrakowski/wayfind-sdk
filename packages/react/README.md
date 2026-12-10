# @wayfind-sdk/react

React provider, hooks and map components for wayfind-sdk. Part of [wayfind-sdk](https://github.com/martinkrakowski/wayfind-sdk); not yet published.

Peer dependencies: `react` and `react-dom` (18 or 19). The map library is yours: you pass `createMap` and `Marker` from `maplibre-gl`.

```tsx
import maplibregl from 'maplibre-gl';
import { parseVenue } from '@wayfind-sdk/core';
import { RouteLayer, useRoute, VenueMapView, WayfindProvider } from '@wayfind-sdk/react';

const venue = parseVenue(geojson);

function Route({ request }) {
  const state = useRoute(request);
  return <RouteLayer route={state.status === 'success' ? state.route : null} fit />;
}

export function App({ request }) {
  return (
    <WayfindProvider venue={venue}>
      <VenueMapView
        createMap={(container) => new maplibregl.Map({ container, style, center, zoom })}
        Marker={maplibregl.Marker}
        style={{ height: 480 }}
      >
        <Route request={request} />
      </VenueMapView>
    </WayfindProvider>
  );
}
```

## API

- `WayfindProvider` takes a `venue` and an optional `router`. Without one it creates a local router once per venue. Any `RoutingProvider`, including a remote `WayfindAdapter`, can be passed as `router`.
- `useVenue()` and `useRouter()` read the provider and throw outside it.
- `useRoute(request, options?)` returns `idle`, `loading`, `success` (with `route` and one `maneuvers` array per leg) or `error` (with a `reason` and `message`). A `null` request is idle. Requests with equal content do not refetch, and a stale response never replaces a newer one.
- `VenueMapView` creates the map once, attaches the venue after the map's `load`, and renders its children once the controller exists. `levelId` is controlled when given; `onLevelChange`, `onClick` and `onReady` are optional. `theme`, `labels` and `attachOptions` (`hover`, `labelMinZoom`, `labelLocales`) are read when the venue is attached.
- `useVenueMap()` returns the `VenueMapController`, or `null` before the map is ready.
- `RouteLayer` draws a route (and optional `progressM`) on the surrounding `VenueMapView`; `fit` fits the camera whenever the route changes.

No component touches `window` or `document` while rendering, so server rendering is safe; the map is created in an effect.
