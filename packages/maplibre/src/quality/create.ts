import { cartographyMapOptions } from '../presentation.js';
import { LOD_TOKENS } from '../style/lod.js';
import type { VenueMapController } from '../types.js';
import { attachQuality } from './attach.js';
import { watchContextLoss } from './context.js';
import { readDeviceHints, resolveQuality } from './detect.js';
import { pixelRatioFor, TIER_SETTINGS } from './tiers.js';
import type { QualityOption, QualityTier } from './tiers.js';

export interface QualityOptions {
  /** Called when the governor lowers the tier or the pixel ratio (only with `auto`). */
  onChange?(event: { tier: QualityTier; pixelRatio: number }): void;
}

export interface Quality {
  readonly tier: QualityTier;
  /** Stop sampling frames and listening for a lost WebGL context. The tier stays as it is. */
  dispose(): void;
}

/**
 * Rendering quality for a venue map. `auto` starts from device hints and lowers resolution, then effects, if frames
 * run long; a tier name fixes it. Also recovers from a lost WebGL context (quality bar B7). Create the map with
 * `qualityMapOptions(option)` so antialiasing matches the tier.
 */
export function createQuality(controller: VenueMapController, option: QualityOption, options: QualityOptions = {}): Quality {
  const { map } = controller;
  const handle = attachQuality(map, option, {
    lod: controller.getActiveTheme()?.lod ?? LOD_TOKENS,
    onChange: ({ tier, pixelRatio }) => {
      controller.setQualityTier(tier);
      options.onChange?.({ tier, pixelRatio });
    },
  });
  controller.setQualityTier(handle.tier);
  const stopWatching = watchContextLoss(map, handle.reapply);
  return {
    get tier() {
      return handle.tier;
    },
    dispose() {
      handle.dispose();
      stopWatching();
    },
  };
}

/**
 * `cartographyMapOptions()` for a tier: MSAA is fixed when the context is created, so `low` turns it off here, and
 * the pixel ratio starts at the tier's cap instead of the device's.
 */
export function qualityMapOptions(option: QualityOption): ReturnType<typeof cartographyMapOptions> & { pixelRatio: number } {
  const hints = readDeviceHints();
  const tier = resolveQuality(option, hints);
  return { ...cartographyMapOptions(), pixelRatio: pixelRatioFor(tier, hints.devicePixelRatio ?? 1), canvasContextAttributes: { antialias: TIER_SETTINGS[tier].msaa } };
}
