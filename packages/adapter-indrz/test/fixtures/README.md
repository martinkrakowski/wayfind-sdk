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
