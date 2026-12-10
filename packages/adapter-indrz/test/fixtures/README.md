Synthetic. Shaped from the public API surface, not captured from a server.

These files were written by hand (and generated from the Harbour Mall fixture venue) to the field names the adapter reads. No INDRZ server was contacted and no INDRZ data, schema or documentation is copied here. Coordinates are EPSG:3857 metres, converted from Harbour Mall's WGS84 positions.

| File | Used for |
|---|---|
| `buildings.json` | one building, paginated wrapper |
| `floors.json` | floors 1 and 2; floor 1 has an outline, floor 2 does not |
| `spaces-floor-1.json`, `spaces-floor-2.json` | spaces as a FeatureCollection and as a `{ results }` list |
| `spaces-paginated-page1.json`, `spaces-paginated-page2.json` | pagination, with a `next` link on another host |
| `poi.json`, `poi-category.json` | points of interest, one on a floor outside the venue |
| `search-books.json` | search hits, one not in the venue |
| `route-*.json` | route responses and the two error bodies |

When a recorded set replaces a file (see `scripts/record-fixtures.mjs`), keep its name, and add a test tied to it for each "verify against a live instance" item in `docs/briefs/adapters.md`. Commit recorded files only from a server whose data you may publish.

## `recorded/`

Responses recorded from a staging INDRZ server (backend 3.1.5, commit `3769233`) holding the Greenfield Commons fixture on levels L1 and L2, by `scripts/record-fixtures.mjs`. The venue is invented and CC0, so the data is publishable; the token is never written. Ids are the server's (space 9 is on level 0, space 55 on level 1). `test/recorded.test.ts` replays them. Paged lists keep their `next` links as recorded (a tunnel address); the adapter maps a `next` link onto the configured origin.
