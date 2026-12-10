import type { LevelId, Venue } from '@wayfind-sdk/core';

export type FloorMode = 'single' | 'stacked';

/** Metres from the ground to each level's floor: 0 for every level in single mode, level index times `spacing` when stacked. */
export function levelOffsets(venue: Venue, mode: FloorMode, spacing: number): Map<LevelId, number> {
  return new Map(venue.levels.map((level, index) => [level.id, mode === 'stacked' ? index * spacing : 0]));
}

/** The levels whose ordinal is one below and one above `levelId`, in the venue's level order. */
export function neighbours(venue: Venue, levelId: LevelId): { below?: LevelId; above?: LevelId } {
  const index = venue.levels.findIndex((level) => level.id === levelId);
  const below = venue.levels[index - 1]?.id;
  const above = venue.levels[index + 1]?.id;
  return { ...(below === undefined || index < 1 ? {} : { below }), ...(above === undefined ? {} : { above }) };
}
