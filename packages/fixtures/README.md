# @wayfind-sdk/fixtures

Synthetic venue data (CC0) for tests, examples and demos. Part of [wayfind-sdk](https://github.com/martinkrakowski/wayfind-sdk); not yet published.

## Harbour Mall

`harbourMall` is a two-level shopping centre: 2 levels, 21 spaces, 15 occupants, 20 openings, 39 nodes, 37 edges and 4 connectors (138 features), with no points of interest.

Everything in it is invented. The shop names, the layout and the coordinates are fictional, and the anchor point (`HARBOUR_MALL_ORIGIN`, 45 N 30 W) is in the middle of an ocean on purpose, so no real place is described.

The geometry is authored in local metres and converted with `localToLngLat`. The generated copy lives in `venues/harbour-mall.venue.geojson`; regenerate it with `UPDATE_FIXTURE=1 npx vitest run packages/fixtures`.

## Greenfield Commons

`greenfieldCommons` is a three-level mall (P1, L1, L2) for the example app, the visual goldens and the INDRZ staging server. It is invented too: no real mall, shop or occupant is described. Unlike Harbour Mall it is georeferenced on real open land, the former airfield at Downsview in North York, Toronto, so the optional street-map underlay (`@wayfind-sdk/maplibre/basemap`) has realistic streets around an empty site. `GREENFIELD_COMMONS_ORIGIN` is the south-west corner of the footprint and `GREENFIELD_COMMONS_BEARING` (150 degrees) turns the local grid clockwise so the Transit Plaza faces north-north-west, toward the subway; both are passed to `localToLngLat`. The reasoning behind the site is in the comment on `GREENFIELD_COMMONS_ORIGIN`. Regenerate the data with `npm run build:venue -w @wayfind-sdk/fixtures`; no id changes when the venue moves.

Data is licensed CC0 (see `LICENSE-DATA`).
