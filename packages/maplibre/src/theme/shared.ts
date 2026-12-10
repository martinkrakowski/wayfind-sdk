import type { WayfindTheme } from './types.js';

/** Tokens both built-in themes share. A theme spreads these and overrides what differs. */
export const sharedTokens: Pick<WayfindTheme, 'elevation' | 'interaction' | 'opacity' | 'route' | 'type' | 'lod'> = {
  elevation: { unitHeight: 3, navUnitHeight: 2.4, rimWidth: 0.2, roofCap: 0.05, connectorHeight: 3, floorSpacing: 8, slabM: 0.3, connectorWidthM: 1.8 },
  interaction: { liftM: 0.6, liftMs: 180, focusRingWidthM: 0.5, focusRingRaiseM: 0.4 },
  opacity: { ghostBelow: 0.35, ghostAbove: 0.15, xray: 0.25, stackedInactive: 0.5 },
  route: {
    widthStops: [[17, 3], [20, 6], [22, 10]],
    casingPx: 2,
    cornerRadiusM: 0.75,
    ribbonWidthM: 1.4,
    chevronSpacingPx: 56,
    sheen: false,
  },
  type: {
    fontStack: ['Wayfind Sans', 'system-ui', 'sans-serif'],
    unitSizeStops: [[18, 11], [20, 13], [22, 16]],
    amenitySizePx: 14,
    haloWidthPx: 1.5,
    maxWidthEm: 7,
    scale: 1,
  },
  lod: { rimMinZoom: 18, contactMinZoom: 17.5, blockMinZoom: 16 },
};
