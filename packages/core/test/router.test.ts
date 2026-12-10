import { describe, expect, it } from 'vitest';
import { createLocalRouter, parseVenue, type RouteResult, type Venue, type VenueCollection } from '@wayfind-sdk/core';
import { harbourMall, harbourMallIds as ids } from '@wayfind-sdk/fixtures';

const venue = parseVenue(harbourMall);
const router = createLocalRouter(venue);
const books = 'occ-tidewater-books';
const kelp = 'occ-kelp-home';

function okRoute(result: RouteResult): Extract<RouteResult, { ok: true }>['route'] {
  if (!result.ok) throw new Error(`expected a route, got ${result.reason}: ${result.message}`);
  return result.route;
}
const connectorsOf = (r: ReturnType<typeof okRoute>): (string | undefined)[] =>
  r.legs.flatMap((l) => l.segments.map((s) => s.exitVia?.connectorId)).filter((c) => c !== undefined);

describe('router', () => {
  it('router: west entrance to Tidewater Books is 55 m, one segment, step-free', () => {
    const route = okRoute(router.routeSync({ origin: ids.westEntrance!, destination: books }));
    expect(route.distanceM).toBeCloseTo(55, 0);
    expect(Math.abs(route.distanceM - 55)).toBeLessThan(0.2);
    expect(Math.abs(route.durationS - 55 / 1.2)).toBeLessThan(0.2);
    expect(route.legs).toHaveLength(1);
    expect(route.legs[0]!.segments).toHaveLength(1);
    expect(route.legs[0]!.segments[0]!.exitVia).toBeUndefined();
    expect(route.stepFree).toBe(true);
    expect(route.levelIds).toEqual(['level-1']);
    expect(route.legs[0]!.origin).toMatchObject({ nodeId: 'n1-c-0', featureId: 'op-west-entrance', snapDistanceM: 0 });
    expect(route.legs[0]!.destination.nodeId).toBe('n-l1-n3');
  });

  it('router: west entrance to Kelp & Co. Home is 75 m and 77.5 s via conn-escalator-up', () => {
    const route = okRoute(router.routeSync({ origin: ids.westEntrance!, destination: kelp }));
    expect(Math.abs(route.distanceM - 75)).toBeLessThan(0.2);
    expect(Math.abs(route.durationS - 77.5)).toBeLessThan(0.2);
    expect(connectorsOf(route)).toEqual(['conn-escalator-up']);
    expect(route.levelIds).toEqual(['level-1', 'level-2']);
    const [first, second] = route.legs[0]!.segments;
    expect(first!.exitVia).toMatchObject({ type: 'escalator', toLevelId: 'level-2', durationS: 15 });
    expect(second!.exitVia).toBeUndefined();
    expect(second!.coordinates[0]).toEqual(venue.nodes.find((n) => n.id === 'n2-c-56')!.position);
    expect(route.stepFree).toBe(false);
  });

  it('router: accessible route to Kelp & Co. Home is 103 m and about 115.8 s via conn-elevator', () => {
    const route = okRoute(router.routeSync({ origin: ids.westEntrance!, destination: kelp, accessible: true }));
    expect(Math.abs(route.distanceM - 103)).toBeLessThan(0.2);
    expect(Math.abs(route.durationS - 115.8)).toBeLessThan(0.2);
    expect(connectorsOf(route)).toEqual(['conn-elevator']);
    expect(route.stepFree).toBe(true);
  });

  it('router: Kelp & Co. Home to west entrance uses conn-escalator-down, 75 m', () => {
    const route = okRoute(router.routeSync({ origin: kelp, destination: ids.westEntrance! }));
    expect(Math.abs(route.distanceM - 75)).toBeLessThan(0.2);
    expect(connectorsOf(route)).toEqual(['conn-escalator-down']);
    expect(route.levelIds).toEqual(['level-2', 'level-1']);
  });

  it('router: avoiding escalators uses conn-stairs', () => {
    const route = okRoute(router.routeSync({ origin: ids.westEntrance!, destination: kelp, avoidConnectorTypes: ['escalator'] }));
    expect(connectorsOf(route)).toEqual(['conn-stairs']);
  });

  it('router: accessible route to Pixel Arcade fails with no-accessible-route', () => {
    const result = router.routeSync({ origin: ids.westEntrance!, destination: ids.pixelArcade!, accessible: true });
    expect(result).toMatchObject({ ok: false, reason: 'no-accessible-route' });
  });

  it('router: non-accessible route to Pixel Arcade is 115 m and stepFree is false', () => {
    const route = okRoute(router.routeSync({ origin: ids.westEntrance!, destination: ids.pixelArcade! }));
    expect(Math.abs(route.distanceM - 115)).toBeLessThan(0.2);
    expect(route.stepFree).toBe(false);
  });

  it('router: l1-s6 fails with endpoint-not-routable on destination', () => {
    const result = router.routeSync({ origin: ids.westEntrance!, destination: ids.nonpublicSpace! });
    expect(result).toMatchObject({ ok: false, reason: 'endpoint-not-routable', endpoint: 'destination' });
  });

  it('router: unknown id fails with unknown-endpoint', () => {
    expect(router.routeSync({ origin: 'nope', destination: books })).toMatchObject({ ok: false, reason: 'unknown-endpoint', endpoint: 'origin' });
    expect(router.routeSync({ origin: books, destination: books, via: ['level-1'] })).toMatchObject({ ok: false, reason: 'endpoint-not-routable', endpoint: 'via:0' });
    expect(router.routeSync({ origin: 'conn-stairs', destination: books })).toMatchObject({ reason: 'endpoint-not-routable' });
  });

  it('router: via Copper Kettle Café gives two legs totalling 65 m', () => {
    const route = okRoute(router.routeSync({ origin: ids.westEntrance!, via: [ids.copperKettle!], destination: books }));
    expect(route.legs).toHaveLength(2);
    expect(Math.abs(route.distanceM - 65)).toBeLessThan(0.2);
    expect(route.legs[1]!.origin.nodeId).toBe(route.legs[0]!.destination.nodeId);
    expect(route.legs[1]!.origin.featureId).toBe(ids.copperKettle);
  });

  it('router: same origin and destination gives a zero-length route', () => {
    const route = okRoute(router.routeSync({ origin: books, destination: books }));
    expect(route.distanceM).toBe(0);
    expect(route.durationS).toBe(0);
    expect(route.legs[0]!.segments).toHaveLength(1);
    expect(route.legs[0]!.segments[0]!.coordinates).toHaveLength(1);
  });

  it('router: VenuePoint origin snaps to the nearest node on its level', () => {
    const node = venue.nodes.find((n) => n.id === 'n1-c-24')!;
    const point = { position: [node.position[0] + 0.00001, node.position[1]] as const, levelId: 'level-1' };
    const route = okRoute(router.routeSync({ origin: point, destination: books }));
    const origin = route.legs[0]!.origin;
    expect(origin.nodeId).toBe('n1-c-24');
    expect(origin.snapDistanceM).toBeGreaterThan(0.5);
    expect(origin.snapDistanceM).toBeLessThan(1.5);
    expect(origin.featureId).toBeUndefined();
    const far = { position: [node.position[0] + 0.01, node.position[1]] as const, levelId: 'level-1' };
    expect(router.routeSync({ origin: far, destination: books })).toMatchObject({ ok: false, reason: 'endpoint-not-routable', endpoint: 'origin' });
  });

  it('router: poi endpoint resolves through its space', () => {
    const source = JSON.parse(JSON.stringify(harbourMall)) as VenueCollection;
    const space = venue.space('l1-n3')!;
    const poiFeature = (id: string, spaceId?: string): unknown => ({
      type: 'Feature',
      geometry: { type: 'Point', coordinates: [...space.center] },
      properties: { kind: 'poi', id, levelId: 'level-1', name: id, categories: ['x'], ...(spaceId === undefined ? {} : { spaceId }) },
    });
    source.features.push(poiFeature('poi-in-space', 'l1-n3') as never, poiFeature('poi-free') as never);
    const withPois = createLocalRouter(parseVenue(source));
    const viaSpace = okRoute(withPois.routeSync({ origin: ids.westEntrance!, destination: 'poi-in-space' }));
    expect(viaSpace.legs[0]!.destination.nodeId).toBe('n-l1-n3');
    expect(Math.abs(viaSpace.distanceM - 55)).toBeLessThan(0.2);
    // Without a space it snaps to the nearest node on its level (the door is 12.5 m away; the concourse is further).
    const snapped = okRoute(withPois.routeSync({ origin: ids.westEntrance!, destination: 'poi-free' }));
    expect(snapped.legs[0]!.destination.nodeId).toBe('n-l1-n3');
  });

  it('router: disconnected inline graph fails with no-route', () => {
    const inline = gridVenue(2, 1, 1, false);
    const result = createLocalRouter(inline).routeSync({ origin: 'g-0-0', destination: 'g-1-0' });
    expect(result).toMatchObject({ ok: false, reason: 'no-route' });
  });

  it('router: three-level elevator merges into one hop', () => {
    const tower = towerVenue();
    const route = okRoute(createLocalRouter(tower).routeSync({ origin: 'a1', destination: 'a3' }));
    const segments = route.legs[0]!.segments;
    expect(segments).toHaveLength(2);
    expect(segments[0]!.exitVia).toMatchObject({ connectorId: 'lift', toLevelId: 'l3', durationS: 60 });
    expect(route.levelIds).toEqual(['l1', 'l3']);
    expect(segments[1]!.coordinates).toHaveLength(1);
  });

  it('router: aborted signal resolves aborted', async () => {
    const aborted = { aborted: true } as AbortSignal;
    await expect(router.route({ origin: ids.westEntrance!, destination: books }, { signal: aborted })).resolves.toMatchObject({ ok: false, reason: 'aborted' });
    await expect(router.route({ origin: ids.westEntrance!, destination: books })).resolves.toMatchObject({ ok: true });
  });

  it('router: rank orders l1-n5 before l2-n4 from the west entrance', () => {
    const ranked = router.rank(ids.westEntrance!, ['l2-n4', 'nope', 'l1-n5', 'l1-s6']);
    expect(ranked.map((r) => r.target)).toEqual(['l1-n5', 'l2-n4']);
    expect(Math.abs(ranked[0]!.distanceM - 95)).toBeLessThan(0.2);
    expect(ranked[0]!.durationS).toBeLessThan(ranked[1]!.durationS);
    expect(router.rank('nope', ['l1-n5'])).toEqual([]);
  });

  it('rank: a same-level target has transferS 0 and levelChanges 0', () => {
    const [same] = router.rank(ids.westEntrance!, ['l1-n5']);
    expect(same).toMatchObject({ target: 'l1-n5', transferS: 0, levelChanges: 0 });
  });

  it('rank: a target two levels away by one elevator has levelChanges 1', () => {
    const [far] = createLocalRouter(towerVenue()).rank('a1', ['a3']);
    expect(far).toMatchObject({ target: 'a3', levelChanges: 1 });
    expect(far!.transferS).toBeGreaterThan(0);
  });

  it('rank: transferS equals durationS minus walking time when costFactor is 1', () => {
    const [far] = createLocalRouter(towerVenue()).rank('a1', ['a3']);
    expect(far).toMatchObject({ transferS: 60, distanceM: 0 });
    expect(far!.durationS - far!.distanceM / towerVenue().walkingSpeedMps).toBeCloseTo(far!.transferS, 6);
  });

  it('router: 50 x 50 grid route equals the Manhattan distance and finishes within 1 s', () => {
    const grid = gridVenue(50, 50, 2, true);
    const started = Date.now();
    const route = okRoute(createLocalRouter(grid).routeSync({ origin: 'g-0-0', destination: 'g-49-49' }));
    expect(Date.now() - started).toBeLessThan(1000);
    expect(Math.abs(route.distanceM - 98 * 2)).toBeLessThan(0.2);
  });
});

// ---- inline venues ----
const O = [-30, 45] as const;
const at = (x: number, y: number): number[] => [O[0] + x / 78626, O[1] + y / 111195];
const levelFeature = (id: string, ordinal: number): unknown => ({
  type: 'Feature',
  geometry: { type: 'Polygon', coordinates: [[at(-5, -5), at(500, -5), at(500, 500), at(-5, 500), at(-5, -5)]] },
  properties: { kind: 'level', id, ordinal, name: id, shortName: id },
});
const nodeFeature = (id: string, levelId: string, x: number, y: number): unknown => ({
  type: 'Feature', geometry: { type: 'Point', coordinates: at(x, y) }, properties: { kind: 'node', id, levelId },
});
const edgeFeature = (id: string, from: string, to: string, a: number[], b: number[]): unknown => ({
  type: 'Feature', geometry: { type: 'LineString', coordinates: [a, b] }, properties: { kind: 'edge', id, from, to },
});
const wrap = (features: unknown[]): Venue =>
  parseVenue({ type: 'FeatureCollection', wayfind: { schema: 1, id: 'inline', name: 'inline' }, features } as unknown as VenueCollection);

function gridVenue(w: number, h: number, step: number, connected: boolean): Venue {
  const features: unknown[] = [levelFeature('l1', 0)];
  for (let x = 0; x < w; x++) for (let y = 0; y < h; y++) features.push(nodeFeature(`g-${x}-${y}`, 'l1', x * step, y * step));
  for (let x = 0; x < w; x++) {
    for (let y = 0; y < h; y++) {
      if (connected && x + 1 < w) features.push(edgeFeature(`ex-${x}-${y}`, `g-${x}-${y}`, `g-${x + 1}-${y}`, at(x * step, y * step), at((x + 1) * step, y * step)));
      if (connected && y + 1 < h) features.push(edgeFeature(`ey-${x}-${y}`, `g-${x}-${y}`, `g-${x}-${y + 1}`, at(x * step, y * step), at(x * step, (y + 1) * step)));
    }
  }
  return wrap(features);
}

function towerVenue(): Venue {
  return wrap([
    levelFeature('l1', 0), levelFeature('l2', 1), levelFeature('l3', 2),
    nodeFeature('a1', 'l1', 0, 0), nodeFeature('a2', 'l2', 0, 0), nodeFeature('a3', 'l3', 0, 0),
    { type: 'Feature', geometry: null, properties: { kind: 'connector', id: 'lift', type: 'elevator', nodeIds: ['a1', 'a2', 'a3'] } },
  ]);
}
