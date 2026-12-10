import type { SpaceCategory } from '@wayfind-sdk/core';
import { EXTRUDED_CATEGORIES } from '@wayfind-sdk/core/render-geometry';

/** Every space category, in a fixed order so expressions and snapshots are stable. */
export const CATEGORIES: readonly SpaceCategory[] = ['unit', 'restroom', 'other', 'nonpublic', 'walkway', 'parking'];

export { EXTRUDED_CATEGORIES } from '@wayfind-sdk/core/render-geometry';

export function isExtruded(category: SpaceCategory): boolean {
  return EXTRUDED_CATEGORIES.includes(category);
}
