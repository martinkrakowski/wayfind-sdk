# @wayfind-sdk/fixtures

Synthetic venue data (CC0) for tests, examples and demos. Part of [wayfind-sdk](https://github.com/martinkrakowski/wayfind-sdk); not yet published.

## Harbour Mall

`harbourMall` is a two-level shopping centre: 2 levels, 21 spaces, 15 occupants, 20 openings, 39 nodes, 37 edges and 4 connectors (138 features), with no points of interest.

Everything in it is invented. The shop names, the layout and the coordinates are fictional, and the anchor point (`HARBOUR_MALL_ORIGIN`, 45 N 30 W) is in the middle of an ocean on purpose, so no real place is described.

The geometry is authored in local metres and converted with `localToLngLat`. The generated copy lives in `venues/harbour-mall.venue.geojson`; regenerate it with `UPDATE_FIXTURE=1 npx vitest run packages/fixtures`.

Data is licensed CC0 (see `LICENSE-DATA`).
