import { describe, expect, it } from 'vitest';
import { buildManeuvers, createLocalRouter, parseVenue } from '@wayfind-sdk/core';
import type { LocalRouter, Maneuver, Venue } from '@wayfind-sdk/core';
import { harbourMall, harbourMallIds } from '@wayfind-sdk/fixtures';
import { describeSteps, failureMessage, listDestinations, listEntrances, progressForStep } from './app-state.js';

const venue: Venue = parseVenue(harbourMall);
const router: LocalRouter = createLocalRouter(venue);

function maneuversTo(destination: string, accessible = false): Maneuver[] {
  const result = router.routeSync({ origin: harbourMallIds.westEntrance as string, destination, accessible });
  if (!result.ok) throw new Error(result.message);
  const leg = result.route.legs[0];
  if (!leg) throw new Error('no leg');
  return buildManeuvers(leg, venue);
}

function tidewater(): string {
  const found = listDestinations(venue).find((d) => d.label === 'Tidewater Books');
  if (!found) throw new Error('Tidewater Books missing');
  return found.id;
}

describe('example', () => {
  it('example: listEntrances returns the three entrances', () => {
    const entrances = listEntrances(venue);
    expect(entrances.map((e) => e.label)).toEqual([
      'East Parking Entrance',
      'South Parking Entrance',
      'West Parking Entrance',
    ]);
    expect(entrances.map((e) => e.id)).toContain(harbourMallIds.westEntrance);
  });

  it('example: listDestinations includes occupants and restrooms, sorted', () => {
    const list = listDestinations(venue);
    const labels = list.map((d) => d.label);
    expect(labels).toContain('Tidewater Books');
    expect(labels).toContain('Restrooms');
    expect(list.some((d) => d.group === 'Restrooms')).toBe(true);
    expect(labels).toEqual([...labels].sort((a, b) => a.localeCompare(b)));
  });

  it('example: describeSteps for west entrance to Tidewater Books reads Start walking / Turn left at Northlight Optics / Arrive at Tidewater Books', () => {
    const steps = describeSteps(maneuversTo(tidewater()), venue, 'Tidewater Books');
    expect(steps.map((s) => s.text)).toEqual([
      'Start walking',
      'Turn left at Northlight Optics',
      'Arrive at Tidewater Books',
    ]);
    expect(steps[0]?.distanceText).not.toBe('');
    expect(steps[steps.length - 1]?.distanceText).toBe('');
  });

  it("example: progressForStep returns that manoeuvre's offset", () => {
    const maneuvers = maneuversTo(tidewater());
    maneuvers.forEach((m, i) => expect(progressForStep(maneuvers, i)).toBe(m.offsetM));
    expect(() => progressForStep(maneuvers, maneuvers.length)).toThrow(RangeError);
  });

  it('example: failureMessage tells the user to turn off step-free', () => {
    expect(failureMessage('no-accessible-route', 'x')).toContain('Step-free');
    expect(failureMessage('mystery', 'fallback')).toBe('fallback');
  });
});
