/// <reference types="node" />
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { createLocalRouter, parseVenue, validateVenue, type Route, type RouteResult, type VenueFeature } from '@wayfind-sdk/core';
import {
  GREENFIELD_COMMONS_BEARING, GREENFIELD_COMMONS_IDS as ids, GREENFIELD_COMMONS_ORIGIN, greenfieldCommons, localToLngLat,
} from '../src/index.js';
import { greenfieldCommonsJson } from '../src/greenfield-commons/build.js';

const venue = parseVenue(greenfieldCommons);
const router = createLocalRouter(venue);
const features = greenfieldCommons.features;
const ofKind = (kind: VenueFeature['properties']['kind']): VenueFeature[] =>
  features.filter((f) => f.properties.kind === kind);

const ENTRANCES = [ids.northEntrance, ids.eastEntrance, ids.transitPlaza];
const GEOJSON_PATH = fileURLToPath(new URL('../src/greenfield-commons/venue.json', import.meta.url));

function okRoute(result: RouteResult): Route {
  if (!result.ok) throw new Error(`expected a route, got ${result.reason}: ${result.message}`);
  return result.route;
}
const hops = (route: Route): string[] =>
  route.legs.flatMap((l) => l.segments.flatMap((s) => (s.exitVia === undefined ? [] : [s.exitVia.type])));
const areaM2 = (id: string): number => {
  const f = features.find((x) => x.properties.id === id);
  if (f?.geometry?.type !== 'Polygon') throw new Error(`no polygon for ${id}`);
  const ring = f.geometry.coordinates[0] ?? [];
  const lng0 = ring[0]?.[0] ?? 0;
  const lat0 = ring[0]?.[1] ?? 0;
  const mx = (111319.49 * Math.cos((lat0 * Math.PI) / 180));
  let sum = 0;
  for (let i = 0; i + 1 < ring.length; i++) {
    const [x1, y1] = [((ring[i]?.[0] ?? 0) - lng0) * mx, ((ring[i]?.[1] ?? 0) - lat0) * 111319.49];
    const [x2, y2] = [((ring[i + 1]?.[0] ?? 0) - lng0) * mx, ((ring[i + 1]?.[1] ?? 0) - lat0) * 111319.49];
    sum += x1 * y2 - x2 * y1;
  }
  return Math.abs(sum) / 2;
};
const traffic = (id: string): unknown =>
  ((venue.get(id) as { ext?: { greenfield?: { traffic?: unknown } } } | undefined)?.ext?.greenfield ?? {}).traffic;

describe('greenfield commons', () => {
  it('greenfield commons: validates with zero errors', () => {
    const report = validateVenue(greenfieldCommons);
    expect(report.issues.filter((i) => i.severity === 'error')).toEqual([]);
    expect(report.ok).toBe(true);
    expect(report.issues).toEqual([]);
  });

  it('greenfield commons: three levels with ordinals -1, 0, 1', () => {
    expect(venue.levels.map((l) => [l.shortName, l.ordinal])).toEqual([['P1', -1], ['L1', 0], ['L2', 1]]);
    const l2 = venue.level(ids.levelL2);
    expect(l2?.geometry.coordinates).toHaveLength(2);
    expect(venue.level(ids.levelL1)?.geometry.coordinates).toHaveLength(1);
  });

  it('greenfield commons: at least 60 occupants, 4 kiosks under 10 m², 2 anchors', () => {
    expect(venue.occupants.length).toBeGreaterThanOrEqual(60);
    const kiosks = venue.occupants.filter((o) => areaM2(o.spaceIds[0] ?? '') < 10);
    expect(kiosks.length).toBeGreaterThanOrEqual(4);
    const anchors = venue.occupants.filter((o) => areaM2(o.spaceIds[0] ?? '') > 1000);
    expect(anchors.map((o) => o.id).sort()).toEqual([ids.anchorEast, ids.anchorWest].sort());
    for (const a of anchors) expect(typeof a.name === 'object' && a.name.fr !== undefined).toBe(true);
    expect(venue.occupants.filter((o) => traffic(o.id) === 'low').length).toBeGreaterThanOrEqual(10);
    expect(venue.occupants.every((o) => ['high', 'medium', 'low'].includes(traffic(o.id) as string))).toBe(true);
    const cats = new Set(venue.occupants.flatMap((o) => o.categories));
    for (const c of ['apparel', 'beauty', 'books', 'electronics', 'home', 'toys', 'grocery', 'pharmacy', 'cafe', 'restaurant', 'fast-food', 'bakery', 'dessert', 'shopping', 'food', 'services']) {
      expect(cats.has(c)).toBe(true);
    }
    const closedMondays = venue.occupants.filter(
      (o) => (o.ext as { greenfield: { hours: { mon: unknown } } }).greenfield.hours.mon === null,
    );
    expect(closedMondays.length).toBeGreaterThanOrEqual(1);
  });

  it('greenfield commons: restrooms on every level', () => {
    const restrooms = venue.spaces.filter((s) => s.category === 'restroom');
    for (const level of venue.levels) expect(restrooms.some((s) => s.levelId === level.id)).toBe(true);
    expect(restrooms.filter((s) => s.levelId === ids.levelL1 && s.id.includes('family'))).toHaveLength(2);
  });

  it('greenfield commons: layout has the stated parking zones, food court and entrances', () => {
    expect(venue.space(ids.parkingA)?.name).toBe('P1-A');
    expect(venue.space(ids.parkingB)?.name).toBe('P1-B');
    const food = venue.occupants.filter((o) => o.categories.includes('food') && venue.space(o.spaceIds[0] ?? '')?.levelId === ids.levelL2);
    expect(food.length).toBeGreaterThanOrEqual(8);
    expect(venue.openings.filter((o) => o.entrance).map((o) => o.id).sort()).toEqual([...ENTRANCES].sort());
    expect(venue.connectors.map((c) => c.type).sort()).toEqual(['elevator', 'elevator', 'escalator', 'escalator', 'stairs', 'stairs']);
  });

  it('greenfield commons: every occupant is reachable step-free from every entrance', () => {
    for (const origin of ENTRANCES) {
      for (const o of venue.occupants) {
        const route = okRoute(router.routeSync({ origin, destination: o.id, accessible: true }));
        expect(route.stepFree).toBe(true);
        expect(hops(route).every((t) => t === 'elevator')).toBe(true);
      }
    }
  });

  it('greenfield commons: the default route from P1-A to an L2 store may use stairs; the step-free route uses only elevators', () => {
    const request = { origin: ids.parkingA, destination: ids.hearthstoneHomeware };
    const fast = okRoute(router.routeSync(request));
    expect(hops(fast)).toContain('stairs');
    const stepFree = okRoute(router.routeSync({ ...request, accessible: true }));
    expect(stepFree.stepFree).toBe(true);
    expect(hops(stepFree).length).toBeGreaterThan(0);
    expect(hops(stepFree).every((t) => t === 'elevator')).toBe(true);
  });

  it('greenfield commons: a route that changes floor twice exists (P1 → L1 → L2)', () => {
    const route = okRoute(
      router.routeSync({ origin: ids.parkingA, via: [ids.kioskPretzelPost], destination: ids.paperKiteToys }),
    );
    expect(route.levelIds).toEqual([ids.levelP1, ids.levelL1, ids.levelL2]);
    expect(hops(route)).toHaveLength(2);
  });

  it('greenfield commons: escalators are one-way in the stated direction', () => {
    const up = venue.connectors.find((c) => c.id === ids.escalatorUp);
    const down = venue.connectors.find((c) => c.id === ids.escalatorDown);
    expect(up).toMatchObject({ type: 'escalator', direction: 'up', accessible: false });
    expect(down).toMatchObject({ type: 'escalator', direction: 'down', accessible: false });
    const [lower, upper] = up?.nodeIds ?? [];
    const [dLower, dUpper] = down?.nodeIds ?? [];
    expect(venue.nodes.find((n) => n.id === lower)?.levelId).toBe(ids.levelL1);
    expect(venue.nodes.find((n) => n.id === upper)?.levelId).toBe(ids.levelL2);
    const avoidStairsAndElevators = ['stairs', 'elevator'] as const;
    const upRoute = okRoute(router.routeSync({ origin: lower ?? '', destination: upper ?? '', avoidConnectorTypes: avoidStairsAndElevators }));
    expect(hops(upRoute)).toEqual(['escalator']);
    const downRoute = okRoute(router.routeSync({ origin: dUpper ?? '', destination: dLower ?? '', avoidConnectorTypes: avoidStairsAndElevators }));
    expect(hops(downRoute)).toEqual(['escalator']);
    // Against the arrow the up escalator is unusable: the only escalator a descent can take is the down one.
    const against = okRoute(router.routeSync({ origin: upper ?? '', destination: lower ?? '', avoidConnectorTypes: avoidStairsAndElevators }));
    const used = against.legs.flatMap((l) => l.segments.flatMap((s) => (s.exitVia === undefined ? [] : [s.exitVia.connectorId])));
    expect(used).toEqual([ids.escalatorDown]);
  });

  it('greenfield commons: connectors report stepFree correctly', () => {
    const byType = new Map(venue.connectors.map((c) => [c.type, new Set<boolean>()]));
    for (const c of venue.connectors) byType.get(c.type)?.add(c.accessible);
    expect([...(byType.get('elevator') ?? [])]).toEqual([true]);
    expect([...(byType.get('stairs') ?? [])]).toEqual([false]);
    expect([...(byType.get('escalator') ?? [])]).toEqual([false]);
  });

  it('greenfield commons: a route can pass behind the west anchor', () => {
    const route = okRoute(router.routeSync({
      origin: 'c1-9', destination: 'c1-72', via: [ids.rearArcadeNode],
    }));
    const lats = route.legs.flatMap((l) => l.segments.flatMap((s) => s.coordinates.map((c) => c[1])));
    const anchorTop = venue.bounds(ids.levelL1)[1] + (84 / 111319.49);
    expect(Math.max(...lats)).toBeGreaterThan(anchorTop);
  });

  it('greenfield commons: ids are unique and match GREENFIELD_COMMONS_IDS', () => {
    const all = features.map((f) => f.properties.id);
    expect(new Set(all).size).toBe(all.length);
    const known = new Set([...all, ...venue.occupants.map((o) => o.id)]);
    for (const [key, id] of Object.entries(ids)) expect(known.has(id), `${key} -> ${id}`).toBe(true);
    expect(ofKind('occupant').length).toBe(venue.occupants.length);
  });

  it('greenfield commons: build.ts output equals the committed venue.json', () => {
    expect(readFileSync(GEOJSON_PATH, 'utf8')).toBe(greenfieldCommonsJson());
    expect(JSON.parse(readFileSync(GEOJSON_PATH, 'utf8'))).toEqual(greenfieldCommons);
  });

  it('greenfield commons: every feature and occupant id is exactly the set recorded before georeferencing', () => {
    const recorded = JSON.parse(readFileSync(fileURLToPath(new URL('./greenfield-commons.ids.json', import.meta.url)), 'utf8')) as string[];
    expect(features.map((f) => f.properties.id).sort()).toEqual(recorded);
  });

  it('greenfield commons: sits at Downsview, Toronto, with the Transit Plaza on the north-west side', () => {
    const [lng, lat] = GREENFIELD_COMMONS_ORIGIN;
    expect(lat).toBeGreaterThan(43.73);
    expect(lat).toBeLessThan(43.76);
    expect(lng).toBeGreaterThan(-79.49);
    expect(lng).toBeLessThan(-79.46);
    const plaza = features.find((f) => f.properties.id === ids.transitPlaza);
    const centre = localToLngLat(GREENFIELD_COMMONS_ORIGIN, 90, 45, GREENFIELD_COMMONS_BEARING);
    const at = plaza?.geometry?.coordinates as [number, number] | undefined;
    const [plazaLng, plazaLat] = at ?? [Number.NaN, Number.NaN];
    expect(plazaLng).toBeLessThan(centre[0]);
    expect(plazaLat).toBeGreaterThan(centre[1]);
  });
});
