import type { MapLike } from '../types.js';
import type { WayfindTheme } from '../theme/types.js';
import { applyRouteEffects, applyTierEffects } from './apply.js';
import { readDeviceHints, resolveQuality } from './detect.js';
import { watchMoveFrames } from './frames.js';
import { createGovernor } from './governor.js';
import { pixelRatioFor, TIER_SETTINGS } from './tiers.js';
import type { QualityOption, QualityTier, TierSettings } from './tiers.js';

export interface QualityHooks {
  lod: WayfindTheme['lod'];
  /** Called after the tier or the pixel ratio changed, with the new values. */
  onChange?(change: { tier: QualityTier; pixelRatio: number; settings: TierSettings }): void;
}

export interface QualityHandle {
  readonly tier: QualityTier;
  readonly settings: TierSettings;
  /** Put the tier's effects back after something recreated layers or the GL context. */
  reapply(): void;
  dispose(): void;
}

/** Applies a tier to a live map and, for `auto`, lets the governor lower it while the camera moves. */
export function attachQuality(map: MapLike, option: QualityOption, hooks: QualityHooks): QualityHandle {
  const hints = readDeviceHints();
  const device = hints.devicePixelRatio ?? 1;
  let tier = resolveQuality(option, hints);
  let ratio = pixelRatioFor(tier, device);
  const reapply = (): void => {
    map.setPixelRatio?.(ratio);
    applyTierEffects(map, TIER_SETTINGS[tier], hooks.lod);
  };
  // The route controller adds its layers after the venue, so the route switches run again when layers appear.
  const onStyleData = (): void => applyRouteEffects(map, TIER_SETTINGS[tier]);
  const governor = option === 'auto' ? createGovernor({ tier, devicePixelRatio: device }) : undefined;
  const stop = governor
    ? watchMoveFrames(
        map,
        (ms) => {
          const change = governor.push(ms);
          if (!change) return;
          ratio = change.pixelRatio;
          tier = change.tier;
          reapply();
          hooks.onChange?.({ tier, pixelRatio: ratio, settings: TIER_SETTINGS[tier] });
        },
        () => governor.reset(),
      )
    : undefined;
  map.on('styledata', onStyleData);
  reapply();
  return {
    get tier() {
      return tier;
    },
    get settings() {
      return TIER_SETTINGS[tier];
    },
    reapply,
    dispose: () => {
      stop?.();
      map.off('styledata', onStyleData);
    },
  };
}
