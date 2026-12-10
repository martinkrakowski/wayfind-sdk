/** Quality tiers: what each one turns on (quality bar B1, B2, B7; P8). */
export type QualityTier = 'high' | 'balanced' | 'low';
/** What a host asks for. `auto` picks a tier from device hints and lets the governor lower it. */
export type QualityOption = 'auto' | QualityTier;

export interface TierSettings {
  /** Multisample anti-aliasing. Fixed when the map is created (`cartographyMapOptions`). */
  readonly msaa: boolean;
  /** Highest device pixel ratio the canvas renders at. */
  readonly pixelRatioCap: number;
  /** Rim caps on blocks (the inset roof layer). */
  readonly rimCaps: boolean;
  /** The offset drop shadow under blocks. The thin contact shadow is on in every tier. */
  readonly dropShadow: boolean;
  /** The floor below drawn through atrium voids (multi-floor, P5). */
  readonly ghostFloors: boolean;
  /** Soft glow under the route line. */
  readonly routeGlow: boolean;
  /** The moving highlight along the route. */
  readonly routeSheen: boolean;
  /** Hide HTML markers that stand behind a block. */
  readonly markerOcclusion: boolean;
}

const HIGH: TierSettings = { msaa: true, pixelRatioCap: 2, rimCaps: true, dropShadow: true, ghostFloors: true, routeGlow: true, routeSheen: true, markerOcclusion: true };

export const TIER_SETTINGS: Readonly<Record<QualityTier, TierSettings>> = {
  high: HIGH,
  balanced: { ...HIGH, pixelRatioCap: 1.5, routeSheen: false },
  low: { msaa: false, pixelRatioCap: 1, rimCaps: false, dropShadow: false, ghostFloors: false, routeGlow: false, routeSheen: false, markerOcclusion: false },
};

/** The next tier down, or undefined from `low`. */
export const lowerTier = (tier: QualityTier): QualityTier | undefined => ({ high: 'balanced', balanced: 'low' } as const)[tier as 'high' | 'balanced'];

/** The pixel ratio a canvas should use: the device's, within the tier's cap and never below 1. */
export function pixelRatioFor(tier: QualityTier, devicePixelRatio: number): number {
  return Math.max(1, Math.min(devicePixelRatio, TIER_SETTINGS[tier].pixelRatioCap));
}
