import { localize } from '@wayfind-sdk/core';
import type { LevelId, Space, Venue } from '@wayfind-sdk/core';

/**
 * Every sentence the map says or labels itself with. Placeholders in braces are filled by `fill`.
 * Pass `messages` to `attachVenue` to translate or reword any of them.
 */
export interface A11yMessages {
  /** The map's accessible name. `{venue}` is the venue name. */
  mapLabel: string;
  /** Announced when a unit is selected. `{name}`. */
  selected: string;
  cleared: string;
  /** Announced when the floor changes. `{level}`. */
  level: string;
  /** Announced when a route step is shown. `{index}`, `{count}`, `{text}`. */
  step: string;
  unitList: string;
  /** The name of the group of map buttons. */
  controls: string;
  zoomIn: string;
  zoomOut: string;
  rotate: string;
  pitch: string;
  recentre: string;
}

export const DEFAULT_MESSAGES: A11yMessages = {
  mapLabel: '{venue} map',
  selected: '{name} selected',
  cleared: 'Selection cleared',
  level: 'Showing {level}',
  step: 'Step {index} of {count}: {text}',
  unitList: 'Places on this floor',
  controls: 'Map controls',
  zoomIn: 'Zoom in',
  zoomOut: 'Zoom out',
  rotate: 'Rotate map',
  pitch: 'Tilt map',
  recentre: 'Show whole floor',
};

type Value = string | number;

/** Replace `{key}` with the matching value. An unknown key becomes an empty string. */
export function fill(template: string, values: Readonly<Record<string, Value>> = {}): string {
  return template.replace(/\{(\w+)\}/g, (_match, key: string) => String(values[key] ?? ''));
}

/** The name people know a space by: its occupant's name, else its own. Undefined when it has neither. */
export function spaceName(venue: Venue, space: Space, locales: readonly string[] = []): string | undefined {
  const occupant = venue.occupantsOfSpace(space.id)[0];
  return localize(occupant ? occupant.name : space.name, locales) || undefined;
}

/** True for spaces a person looks for: named, and not corridors or back-of-house. */
export function isListable(venue: Venue, space: Space, locales: readonly string[] = []): boolean {
  return space.category !== 'walkway' && space.category !== 'nonpublic' && spaceName(venue, space, locales) !== undefined;
}

export function describeSelection(messages: A11yMessages, name: string | undefined): string {
  return name === undefined ? messages.cleared : fill(messages.selected, { name });
}

export function describeLevel(messages: A11yMessages, venue: Venue, levelId: LevelId, locales: readonly string[] = []): string {
  const name = localize(venue.level(levelId)?.name, locales) || levelId;
  return fill(messages.level, { level: name });
}

export function describeStep(messages: A11yMessages, index: number, count: number, text: string): string {
  return fill(messages.step, { index: index + 1, count, text });
}
