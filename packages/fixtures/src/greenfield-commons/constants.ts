import type { FeatureId, LngLat } from '@wayfind-sdk/core';

/** Local-grid anchor, mid-ocean on purpose. Greenfield Commons and everything in it is invented. */
export const GREENFIELD_COMMONS_ORIGIN: LngLat = [-40, 35];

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
