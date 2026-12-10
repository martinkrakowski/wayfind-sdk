import type { SpaceCategory } from '@wayfind-sdk/core';

/** Every space category, in a fixed order so expressions and snapshots are stable. */
export const CATEGORIES: readonly SpaceCategory[] = ['unit', 'restroom', 'other', 'nonpublic', 'walkway', 'parking'];

/** Categories drawn as blocks. Walkways and parking lie flat on the floor. */
export const EXTRUDED_CATEGORIES: readonly SpaceCategory[] = ['unit', 'restroom', 'other', 'nonpublic'];

export function isExtruded(category: SpaceCategory): boolean {
  return EXTRUDED_CATEGORIES.includes(category);
}
