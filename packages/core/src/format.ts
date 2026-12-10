import { localize } from './localize.js';
import { messagesEn } from './messages/en.js';
import type { ConnectorType, Maneuver, TurnDirection, Venue } from './types.js';

export interface MessageCatalog {
  depart(): string;
  turn(ctx: { direction: TurnDirection; landmark?: string }): string;
  /** A turn soon after another that named the same landmark. Optional: falls back to `turn`. */
  turnThen?(ctx: { direction: TurnDirection }): string;
  levelChange(ctx: { connectorType: ConnectorType; direction: 'up' | 'down'; levelName: string }): string;
  arrive(ctx: { name?: string }): string;
}

export interface FormatOptions {
  venue?: Venue;
  locales?: readonly string[];
  messages?: MessageCatalog;
  destinationName?: string;
}

/** Renders one manoeuvre as an instruction, in English unless a catalogue is supplied. */
export function formatManeuver(maneuver: Maneuver, options: FormatOptions = {}): string {
  const messages = options.messages ?? messagesEn;
  const locales = options.locales ?? [];
  switch (maneuver.type) {
    case 'depart':
      return messages.depart();
    case 'turn': {
      if (maneuver.followsTurn === true && messages.turnThen) return messages.turnThen({ direction: maneuver.direction });
      const landmark = maneuver.landmark && localize(maneuver.landmark.name, locales);
      return messages.turn(
        landmark === undefined || landmark === '' || landmark === null
          ? { direction: maneuver.direction }
          : { direction: maneuver.direction, landmark },
      );
    }
    case 'level-change': {
      const level = options.venue?.level(maneuver.toLevelId);
      const levelName = (level && localize(level.name, locales)) || maneuver.toLevelId;
      return messages.levelChange({
        connectorType: maneuver.connectorType,
        direction: maneuver.direction,
        levelName,
      });
    }
    case 'arrive':
      return messages.arrive(
        options.destinationName === undefined ? {} : { name: options.destinationName },
      );
  }
}

const FEET_PER_METRE = 3.28084;
const FEET_PER_MILE = 5280;

function formatMetric(distanceM: number): string {
  if (distanceM < 10) return `${Math.max(1, Math.round(distanceM))} m`;
  if (distanceM < 1000) return `${Math.round(distanceM / 5) * 5} m`;
  return `${(distanceM / 1000).toFixed(1)} km`;
}

function formatImperial(distanceM: number): string {
  const feet = distanceM * FEET_PER_METRE;
  if (feet < 1000) return `${Math.max(10, Math.round(feet / 10) * 10)} ft`;
  return `${(feet / FEET_PER_MILE).toFixed(1)} mi`;
}

/** Human distance: metric (default) or imperial. */
export function formatDistance(distanceM: number, options: { units?: 'metric' | 'imperial' } = {}): string {
  return options.units === 'imperial' ? formatImperial(distanceM) : formatMetric(distanceM);
}

/** Whole minutes, at least `1 min`. */
export function formatDuration(durationS: number): string {
  return `${Math.max(1, Math.round(durationS / 60))} min`;
}
