import type { FeatureId, LngLat } from '@wayfind-sdk/core';

/**
 * Local-grid anchor: the south-west corner of the footprint, on open land at Downsview, North York,
 * Toronto (the former airfield beside Downsview Park). Greenfield Commons is an invented venue, not a
 * real mall; it is placed on empty ground only so a street-map underlay behind it looks realistic.
 *
 * Why here (checked against OpenStreetMap data, 2026-12): the 180 x 90 m footprint plus a 15 m margin
 * for the entrances lies on cleared airfield grass, 88 m or more from any mapped building, road, rail
 * line, apron, runway or path (see GREENFIELD_COMMONS_BEARING for the rotation). The Transit Plaza
 * (local y = 0, the south edge) faces bearing 330, toward the Downsview Park subway station (about
 * 1.5 km away at bearing 328) and the road network beyond the airfield; Sheppard West station lies
 * about 1 km north-north-east. Parking (level P1) sits under the building, so it needs no extra land.
 * Centre of the footprint: about 43.74114 N, 79.46769 W.
 *
 * Placeholder history: the anchor was [-40, 35], mid-ocean, until the street-map underlay was added.
 */
export const GREENFIELD_COMMONS_ORIGIN: LngLat = [-79.467, 43.7419];

/**
 * Clockwise rotation of the local grid, in degrees: the venue's local +y ("north") points this far
 * clockwise from true north. 150 degrees turns the Transit Plaza (local -y) to bearing 330.
 * Pass it as the fourth argument of `localToLngLat` and add it to a camera bearing to look "up the venue".
 */
export const GREENFIELD_COMMONS_BEARING = 150;

/** Named handles for tests, demos and docs. Every value is a feature id in the venue. */
export const GREENFIELD_COMMONS_IDS = {
  levelP1: 'level-p1',
  levelL1: 'level-l1',
  levelL2: 'level-l2',
  northEntrance: 'op-north-entrance',
  eastEntrance: 'op-east-entrance',
  transitPlaza: 'op-transit-plaza',
  parkingA: 'sp-p1-a',
  parkingB: 'sp-p1-b',
  parkingLobby: 'sp-p1-lobby',
  atriumCourt: 'sp-l1-atrium-court',
  foodCourtSeating: 'sp-l2-food-court-seating',
  anchorWest: 'occ-aldermoor-fenwick',
  anchorEast: 'occ-larkspur-hale',
  restroomP1: 'sp-p1-restroom',
  restroomL1West: 'sp-l1-restroom-west',
  restroomL1East: 'sp-l1-restroom-east',
  familyRestroomL1West: 'sp-l1-family-west',
  familyRestroomL1East: 'sp-l1-family-east',
  restroomL2West: 'sp-l2-restroom-west',
  restroomL2East: 'sp-l2-restroom-east',
  rearArcadeNode: 'n-l1-arcade-w',
  elevatorCentral: 'conn-elevator-central',
  elevatorEast: 'conn-elevator-east',
  escalatorUp: 'conn-escalator-up',
  escalatorDown: 'conn-escalator-down',
  stairsWest: 'conn-stairs-west',
  stairsEast: 'conn-stairs-east',
  kioskPretzelPost: 'occ-pretzel-post',
  stitchInTime: 'occ-stitch-in-time',
  hearthstoneHomeware: 'occ-hearthstone-homeware',
  paperKiteToys: 'occ-paper-kite-toys',
} as const satisfies { readonly [key: string]: FeatureId };
