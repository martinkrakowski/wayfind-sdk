# Greenfield Commons

An invented three-level shopping centre for the example app, the visual-polish work and the downstream Greenfield app. Every name, shape and ID is made up. Data licence: CC0. Harbour Mall stays the small test fixture; this is the showcase.

`venue.json` is generated from compact tables: run `npm run build:venue -w @wayfind-sdk/fixtures` after editing `layout.ts` or `build.ts`, and commit the result. A test fails if the committed file drifts from the build.

| File | Role |
|---|---|
| `layout.ts` | Layout tables in metres: shop rows, kiosks, food court, fixed spaces, nodes, connectors |
| `build.ts` | Turns the tables into the venue (grid metres to `[lng, lat]` around a fixed origin) |
| `constants.ts` | `GREENFIELD_COMMONS_IDS` and the grid origin |
| `index.ts` | Exports `greenfieldCommons` (the raw collection) |

Totals: 3 levels, 62 occupants (23 rated `low` traffic), 6 connectors, 3 entrances. Every occupant carries `ext.greenfield = { traffic, hours }`; a few units are closed on Mondays.

## Levels

Grid: x runs east 0 to 180 m, y runs north 0 to 90 m.

**P1 Parking (ordinal -1)**, 90 x 90 m under the west half. Zones `P1-A` (west) and `P1-B` (south-east), the Parking Lifts Lobby in the middle, restrooms and a plant room (non-public). The lobby reaches the upper levels by the central elevator and the west stairs.

**L1 Ground (ordinal 0)**, 180 x 90 m.
- An east-west concourse (y 36 to 54) with the Atrium Court in the middle (x 78 to 102, a walkable court with four kiosks).
- North Entrance Hall (north) and Transit Plaza (south) open from the court; East Entrance ends the concourse.
- West anchor, Aldermoor & Fenwick Department Store, in the north-west. A service arcade runs behind it, from the West Hall round to the Anchor Link, so a route can pass behind a large block.
- Shops along both sides, grocery, pharmacy, guest services, two restrooms and two family restrooms.

**L2 Upper (ordinal 1)**, 180 x 90 m, same footprint. The atrium is a 24 x 18 m hole in the level polygon.
- West and East Galleries either side of the void, joined by the Atrium Promenade (north) and the food court (south).
- East anchor, Larkspur & Hale Home, Garden and Living Emporium, at the east end.
- Food court: eight units in two columns around the shared seating hall.
- Restrooms west and east, three kiosks.

## Connectors

| Id | Type | Levels | Step-free |
|---|---|---|---|
| `conn-elevator-central` | elevator | P1, L1, L2 (by the atrium) | yes |
| `conn-elevator-east` | elevator | L1, L2 | yes |
| `conn-escalator-up` | escalator, one-way up | L1 to L2 | no |
| `conn-escalator-down` | escalator, one-way down | L2 to L1 | no |
| `conn-stairs-west` | stairs | P1, L1, L2 | no |
| `conn-stairs-east` | stairs | L1, L2 | no |

## Named ids

See `GREENFIELD_COMMONS_IDS` in `constants.ts`. The main ones:

| Constant | Id |
|---|---|
| `northEntrance`, `eastEntrance`, `transitPlaza` | `op-north-entrance`, `op-east-entrance`, `op-transit-plaza` |
| `parkingA`, `parkingB`, `parkingLobby` | `sp-p1-a`, `sp-p1-b`, `sp-p1-lobby` |
| `atriumCourt`, `foodCourtSeating` | `sp-l1-atrium-court`, `sp-l2-food-court-seating` |
| `anchorWest`, `anchorEast` | `occ-aldermoor-fenwick`, `occ-larkspur-hale` |
| `restroomP1`, `restroomL1West`, `restroomL1East`, `restroomL2West`, `restroomL2East` | `sp-p1-restroom`, `sp-l1-restroom-west`, `sp-l1-restroom-east`, `sp-l2-restroom-west`, `sp-l2-restroom-east` |
| `familyRestroomL1West`, `familyRestroomL1East` | `sp-l1-family-west`, `sp-l1-family-east` |
| `elevatorCentral`, `elevatorEast`, `escalatorUp`, `escalatorDown`, `stairsWest`, `stairsEast` | the connector ids above |
