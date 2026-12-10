import { formatDistance, formatManeuver, localize } from '@wayfind-sdk/core';
import type { FeatureId, LevelId, Maneuver, Venue } from '@wayfind-sdk/core';

export interface Destination {
  id: FeatureId;
  label: string;
  levelId: LevelId;
  group: string;
}

export interface StepView {
  text: string;
  distanceText: string;
}

function byLabel(a: { label: string; id: string }, b: { label: string; id: string }): number {
  return a.label.localeCompare(b.label) || a.id.localeCompare(b.id);
}

export function listEntrances(venue: Venue, locales: readonly string[] = []): Array<{ id: FeatureId; label: string }> {
  return venue.openings
    .filter((opening) => opening.entrance)
    .map((opening) => ({ id: opening.id, label: localize(opening.name, locales) ?? opening.id }))
    .sort(byLabel);
}

function capitalize(word: string): string {
  return word.charAt(0).toUpperCase() + word.slice(1);
}

function occupantDestinations(venue: Venue, locales: readonly string[]): Destination[] {
  const out: Destination[] = [];
  for (const occupant of venue.occupants) {
    const space = venue.space(occupant.spaceIds[0] ?? '');
    if (!space) continue;
    const category = occupant.categories[0];
    out.push({
      id: occupant.id,
      label: localize(occupant.name, locales) ?? occupant.id,
      levelId: space.levelId,
      group: category === undefined ? 'Other' : capitalize(category),
    });
  }
  return out;
}

function restroomDestinations(venue: Venue, locales: readonly string[]): Destination[] {
  const out: Destination[] = [];
  for (const space of venue.spaces) {
    const label = localize(space.name, locales);
    if (space.category === 'restroom' && label) {
      out.push({ id: space.id, label, levelId: space.levelId, group: 'Restrooms' });
    }
  }
  return out;
}

/** Occupants, then named restrooms; the whole list sorted by label. */
export function listDestinations(venue: Venue, locales: readonly string[] = []): Destination[] {
  return [...occupantDestinations(venue, locales), ...restroomDestinations(venue, locales)].sort(byLabel);
}

function distanceAfter(maneuvers: readonly Maneuver[], index: number): string {
  const next = maneuvers[index + 1];
  return next ? formatDistance(next.distanceBeforeM) : '';
}

/** One entry per manoeuvre. `distanceText` is how far to walk before the next step; empty for the last. */
export function describeSteps(maneuvers: readonly Maneuver[], venue: Venue, destinationName: string): StepView[] {
  return maneuvers.map((maneuver, index) => ({
    text: formatManeuver(maneuver, { venue, destinationName }),
    distanceText: distanceAfter(maneuvers, index),
  }));
}

/** Metres walked from the start of the leg to that step. */
export function progressForStep(maneuvers: readonly Maneuver[], index: number): number {
  const maneuver = maneuvers[index];
  if (!maneuver) throw new RangeError(`Step index ${index} is out of range (0..${maneuvers.length - 1})`);
  return maneuver.offsetM;
}

export const FAILURE_MESSAGES: { readonly [reason: string]: string } = {
  'no-accessible-route': 'There is no step-free route between these places. Turn off "Step-free route" to see the usual route.',
  'no-route': 'There is no walking route between these places.',
  'unknown-endpoint': 'That place is not part of this venue.',
  'endpoint-not-routable': 'That place cannot be reached on foot.',
  aborted: 'The route request was cancelled.',
  'provider-error': 'The router failed. Try again.',
};

export function failureMessage(reason: string, fallback: string): string {
  return Object.hasOwn(FAILURE_MESSAGES, reason) ? (FAILURE_MESSAGES[reason] as string) : fallback;
}
