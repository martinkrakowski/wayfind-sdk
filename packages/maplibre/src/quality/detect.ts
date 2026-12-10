import type { QualityOption, QualityTier } from './tiers.js';

/** What the browser tells us about the device. Every field is optional: a missing hint never lowers the tier. */
export interface DeviceHints {
  /** `navigator.deviceMemory`, in GiB (coarse; Chromium only). */
  deviceMemoryGb?: number;
  hardwareConcurrency?: number;
  devicePixelRatio?: number;
  /** A touch-first device (`(pointer: coarse)`). */
  coarsePointer?: boolean;
}

/** The tier a device starts on. The governor may lower it from there. */
export function detectTier(hints: DeviceHints): QualityTier {
  const { deviceMemoryGb = Infinity, hardwareConcurrency = Infinity, devicePixelRatio = 1, coarsePointer } = hints;
  if (deviceMemoryGb <= 2 || hardwareConcurrency <= 2) return 'low';
  // A phone pushes the most pixels per watt: a dense screen on a touch device starts one step down too.
  return deviceMemoryGb <= 4 || hardwareConcurrency <= 4 || (coarsePointer && devicePixelRatio >= 3) ? 'balanced' : 'high';
}

type HintedNavigator = Navigator & { deviceMemory?: number };

/** Read the hints from the page. Every field is undefined where there is no window (a server, a test). */
export function readDeviceHints(): DeviceHints {
  const nav = globalThis.navigator as HintedNavigator | undefined;
  return {
    deviceMemoryGb: nav?.deviceMemory,
    hardwareConcurrency: nav?.hardwareConcurrency,
    devicePixelRatio: globalThis.devicePixelRatio,
    coarsePointer: globalThis.matchMedia?.('(pointer: coarse)').matches,
  };
}

/** The tier an option stands for: itself, or a detected one for `auto`. */
export function resolveQuality(option: QualityOption, hints: DeviceHints = readDeviceHints()): QualityTier {
  return option === 'auto' ? detectTier(hints) : option;
}
