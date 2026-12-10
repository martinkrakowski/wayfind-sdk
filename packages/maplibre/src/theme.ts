import type { SpaceCategory } from '@wayfind-sdk/core';
import type { VenueTheme } from './types.js';

const spaceFill: Record<SpaceCategory, string> = {
  unit: '#f4d9a8',
  walkway: '#eceff1',
  restroom: '#b9d9f2',
  parking: '#c9ccd1',
  nonpublic: '#9aa0a6',
  other: '#d9c9ec',
};

export const defaultTheme: VenueTheme = {
  levelFill: '#fafafa',
  spaceFill,
  spaceOutline: '#6b7280',
  selectedFill: '#ffb300',
  hoverFill: '#ffe08a',
  routeColor: '#0b57d0',
  routeCasingColor: '#ffffff',
  routeWalkedColor: '#8ab4f8',
  routeWidthPx: 6,
};

/** Merge a partial theme over the default. The category map is merged key by key. */
export function resolveTheme(partial?: Partial<VenueTheme>): VenueTheme {
  if (!partial) return { ...defaultTheme, spaceFill: { ...defaultTheme.spaceFill } };
  return {
    ...defaultTheme,
    ...partial,
    spaceFill: { ...defaultTheme.spaceFill, ...partial.spaceFill },
  };
}
