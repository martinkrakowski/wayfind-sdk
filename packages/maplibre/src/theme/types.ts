import type { SpaceCategory } from '@wayfind-sdk/core';

/** Every colour, duration and height the cartography draws comes from one of these. */
export interface WayfindTheme {
  name: string;
  scheme: 'light' | 'dark';
  color: {
    background: string;
    floor: string;
    floorEdge: string;
    /** Atrium voids. Drawn by the multi-floor work (P5); kept here so a theme is complete. */
    void: string;
    unit: {
      default: string;
      byCategory: Record<SpaceCategory, string>;
      /** A fixed wall colour, or a darkening applied to each roof colour. */
      wall: string | { darken: number };
      hover: string;
      selected: string;
      selectedWall: string;
      disabled: string;
      focusRing: string;
    };
    label: { text: string; halo: string; muted: string; onSelected: string };
    route: { line: string; casing: string; walked: string; walkedCasing: string; glow: string; chevron: string };
    connector: { elevator: string; escalator: string; stairs: string; ramp: string; icon: string };
    marker: { here: string; hereRing: string; step: string; stepText: string; destination: string; entrance: string };
    ghost: { fill: string; edge: string };
    shadow: string;
  };
  elevation: {
    unitHeight: number;
    navUnitHeight: number;
    rimWidth: number;
    roofCap: number;
    connectorHeight: number;
    floorSpacing: number;
    /** Thickness of a floor slab and of a tread slab, in metres. */
    slabM: number;
    /** Side of an elevator shaft and width of a stair or escalator run, in metres. */
    connectorWidthM: number;
  };
  light: {
    anchor: 'viewport' | 'map';
    position: readonly [radial: number, azimuthal: number, polar: number];
    color: string;
    intensity: number;
    /** Levels (0..255) subtracted from every roof channel so the lit roof lands on its token. */
    roofCompensation: number;
    verticalGradient: boolean;
  };
  shadow: {
    contactWidthPx: number;
    contactBlurPx: number;
    contactOpacity: number;
    dropOffsetPx: readonly [number, number];
    dropOpacity: number;
  };
  /** Selection lift and the keyboard focus ring, in metres, and the lift's duration. */
  interaction: { liftM: number; liftMs: number; focusRingWidthM: number; focusRingRaiseM: number };
  opacity: { ghostBelow: number; ghostAbove: number; xray: number; stackedInactive: number };
  route: {
    widthStops: ReadonlyArray<readonly [zoom: number, px: number]>;
    casingPx: number;
    cornerRadiusM: number;
    /** Width of the stacked-view route ribbon, in metres. */
    ribbonWidthM: number;
    chevronSpacingPx: number;
    sheen: boolean;
  };
  type: {
    fontStack: readonly string[];
    unitSizeStops: ReadonlyArray<readonly [zoom: number, px: number]>;
    amenitySizePx: number;
    haloWidthPx: number;
    maxWidthEm: number;
    scale: number;
  };
  /** Zoom thresholds for the three detail bands. */
  lod: { rimMinZoom: number; contactMinZoom: number; blockMinZoom: number };
}

export type ThemeInput = WayfindTheme | 'light' | 'dark' | 'auto' | 'high-contrast';

export type DeepPartial<T> = T extends readonly unknown[]
  ? T
  : T extends object
    ? { [K in keyof T]?: DeepPartial<T[K]> }
    : T;

export interface ThemeViolation {
  /** Quality-bar criterion id, e.g. `C6`. */
  criterion: string;
  message: string;
}
