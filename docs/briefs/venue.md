# V1. Flagship venue: Greenfield Commons (original, three levels)

**Depends on:** W1, W2 (types, `parseVenue`, `validateVenue`) and W4 (router, for the route tests). Independent of the renderer.

**Purpose.** A realistic, original, multi-floor mall for the example app, the visual-polish briefs (P1–P9) and the downstream Greenfield app. Harbour Mall (W3) stays the small test fixture. This is the showcase.

**Originality rule.** Every name, shape and ID is invented here. Do not trace, copy or approximate any existing venue's floor plan or tenant list. Data licence: CC0.

## Files
- `packages/fixtures/src/greenfield-commons/venue.json`: one FeatureCollection in the SDK venue format.
- `packages/fixtures/src/greenfield-commons/index.ts`: exports `greenfieldCommons` (raw collection) and `GREENFIELD_COMMONS_IDS` (named constants for entrances, anchors, restrooms and connectors).
- `packages/fixtures/src/greenfield-commons/build.ts`: generates `venue.json` from a compact layout description (grid units in metres, converted to `[lng, lat]` around a fixed origin). The JSON is committed; the build is reproducible.
- `packages/fixtures/test/greenfield-commons.test.ts`
- `packages/fixtures/src/greenfield-commons/README.md`: a level-by-level map description and the ID table.

You may add `"build:venue"` to `packages/fixtures/package.json` scripts. No new dependencies.

## Content requirements
- **Levels:** three. `P1` Parking (ordinal -1), `L1` Ground (0), `L2` Upper (1). Level 1 and Level 2 share a footprint of about 180 × 90 m. The parking level sits under the west half.
- **Atrium:** one void spanning L1–L2, about 24 × 18 m, as a hole in the L2 level polygon. The L1 area beneath it is a walkable court with seating.
- **Connectors:**
  - two elevators: one central by the atrium covering P1–L1–L2, and one east covering L1–L2;
  - one escalator pair at the atrium, L1↔L2, one up and one down, one-way;
  - two stairs: west P1–L1–L2 and east L1–L2.
  - Step-free routing must reach every occupant on every level using the elevators only.
- **Entrances (openings, `entrance: true`):** three on L1: North Entrance, East Entrance, Transit Plaza (south). On P1, the parking lifts lobby connects via the central elevator and the west stairs. Name the parking zones P1-A and P1-B.
- **Units:** at least 60 occupants across L1 and L2.
  - Two anchor tenants with long names (one per level, at the ends of the main concourse).
  - At least four kiosks under 10 m².
  - Restrooms on every level (P1 included), with family restrooms on L1.
  - A food court of at least eight units on L2 around a shared seating space.
  - Groups: shopping, food, services. Categories include apparel, beauty, books, electronics, home, toys, grocery, pharmacy, cafe, restaurant, fast food, bakery and dessert.
  - Every name is invented and plausible. Write them in English, plus a `fr` localisation on at least the anchors and services, to exercise `LocalizedString`.
- **Traffic metadata** under `ext.greenfield`: `traffic: 'high' | 'medium' | 'low'` for every occupant, with at least 10 `low`. Optional `hours` (weekly open/close per day; at least one unit closed on Mondays).
- **Navigation graph:**
  - Concourse corridors as nodes and edges with realistic lengths.
  - Every occupant's door node on its frontage.
  - Connectors as graph hops with `stepFree` correct: escalators and stairs false, elevators true.
  - One concourse segment passes behind the west anchor, so a route goes behind a large block (needed by P2).

## Named tests
- `greenfield commons: validates with zero errors`
- `greenfield commons: three levels with ordinals -1, 0, 1`
- `greenfield commons: at least 60 occupants, 4 kiosks under 10 m², 2 anchors`
- `greenfield commons: restrooms on every level`
- `greenfield commons: every occupant is reachable step-free from every entrance`
- `greenfield commons: the default route from P1-A to an L2 store may use stairs; the step-free route uses only elevators`
- `greenfield commons: a route that changes floor twice exists (P1 → L1 → L2)`
- `greenfield commons: escalators are one-way in the stated direction`
- `greenfield commons: ids are unique and match GREENFIELD_COMMONS_IDS`
- `greenfield commons: build.ts output equals the committed venue.json`

## Acceptance
```
npm run build:venue -w @wayfind-sdk/fixtures && git diff --exit-code
npx vitest run packages/fixtures/test/greenfield-commons.test.ts
npm run check
```

## Out of scope
Rendering, photos and logos, live hours logic, and any real-world location or real tenant names.
