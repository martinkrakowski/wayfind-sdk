import { describe, expect, it } from 'vitest';
import {
  formatDistance,
  formatDuration,
  formatManeuver,
  messagesEn,
  parseVenue,
  type ConnectorType,
  type Maneuver,
  type MessageCatalog,
  type TurnDirection,
} from '@wayfind-sdk/core';
import { harbourMall } from '@wayfind-sdk/fixtures';

const venue = parseVenue(harbourMall);
const at = { position: [0, 0] as const, levelId: 'level-1' };
const base = { at, distanceBeforeM: 0, offsetM: 0 };
const turn = (direction: TurnDirection, name?: string): Maneuver => ({
  ...base,
  type: 'turn',
  direction,
  angleDeg: 90,
  ...(name === undefined ? {} : { landmark: { spaceId: 's', name, distanceM: 1 } }),
});
const change = (connectorType: ConnectorType, direction: 'up' | 'down', toLevelId = 'level-2'): Maneuver => ({
  ...base,
  type: 'level-change',
  connectorId: 'c',
  connectorType,
  fromLevelId: 'level-1',
  toLevelId,
  direction,
});

describe('format', () => {
  it('each English string', () => {
    const f = (m: Maneuver, destinationName?: string): string =>
      formatManeuver(m, destinationName === undefined ? { venue } : { venue, destinationName });
    expect(f({ ...base, type: 'depart' })).toBe('Start walking');
    expect(f(turn('left'))).toBe('Turn left');
    expect(f(turn('right'))).toBe('Turn right');
    expect(f(turn('slight-left'))).toBe('Bear left');
    expect(f(turn('slight-right'))).toBe('Bear right');
    expect(f(turn('sharp-left'))).toBe('Turn sharp left');
    expect(f(turn('sharp-right'))).toBe('Turn sharp right');
    expect(f(turn('u-turn'))).toBe('Turn around');
    expect(f(turn('left', 'Northlight Optics'))).toBe('Turn left at Northlight Optics');
    expect(f(change('stairs', 'up'))).toBe('Take the stairs up to Level 2');
    expect(f(change('escalator', 'down', 'level-1'))).toBe('Take the escalator down to Level 1');
    expect(f(change('ramp', 'up'))).toBe('Take the ramp up to Level 2');
    expect(f(change('elevator', 'up'))).toBe('Take the elevator to Level 2');
    expect(formatManeuver(change('stairs', 'up'))).toBe('Take the stairs up to level-2');
    expect(f({ ...base, type: 'arrive' })).toBe('You have arrived');
    expect(f({ ...base, type: 'arrive' }, 'Tidewater Books')).toBe('Arrive at Tidewater Books');
  });

  it('custom catalogue is used', () => {
    const messages: MessageCatalog = {
      ...messagesEn,
      depart: () => 'Go',
      arrive: ({ name }) => `Here: ${name ?? '?'}`,
    };
    expect(formatManeuver({ ...base, type: 'depart' }, { messages })).toBe('Go');
    expect(formatManeuver({ ...base, type: 'arrive' }, { messages, destinationName: 'X' })).toBe('Here: X');
  });

  it('landmark name is localised (fr gives Service à la clientèle)', () => {
    const name = { en: 'Guest Services', fr: 'Service à la clientèle' };
    expect(formatManeuver(turn('right', undefined), { locales: ['fr'] })).toBe('Turn right');
    const m: Maneuver = {
      ...base,
      type: 'turn',
      direction: 'right',
      angleDeg: 90,
      landmark: { spaceId: 'l1-s4', name, distanceM: 5 },
    };
    expect(formatManeuver(m, { locales: ['fr'] })).toBe('Turn right at Service à la clientèle');
    expect(formatManeuver(m, { locales: ['de'] })).toBe('Turn right at Guest Services');
  });

  it('formatDistance metric and imperial boundaries', () => {
    expect(formatDistance(0.2)).toBe('1 m');
    expect(formatDistance(9.4)).toBe('9 m');
    expect(formatDistance(12)).toBe('10 m');
    expect(formatDistance(53)).toBe('55 m');
    expect(formatDistance(999)).toBe('1000 m');
    expect(formatDistance(1000)).toBe('1.0 km');
    expect(formatDistance(1234)).toBe('1.2 km');
    expect(formatDistance(1, { units: 'imperial' })).toBe('10 ft');
    expect(formatDistance(50, { units: 'imperial' })).toBe('160 ft');
    expect(formatDistance(400, { units: 'imperial' })).toBe('0.2 mi');
    expect(formatDistance(1609.344, { units: 'imperial' })).toBe('1.0 mi');
  });

  it('formatDuration minimum is 1 min', () => {
    expect(formatDuration(5)).toBe('1 min');
    expect(formatDuration(0)).toBe('1 min');
    expect(formatDuration(95)).toBe('2 min');
    expect(formatDuration(600)).toBe('10 min');
  });
});
