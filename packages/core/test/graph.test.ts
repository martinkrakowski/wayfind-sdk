import { describe, expect, it } from 'vitest';
import { buildGraph, parseVenue, type VenueCollection } from '@wayfind-sdk/core';
import { harbourMall } from '@wayfind-sdk/fixtures';

const at = (x: number): number[] => [-30 + x / 78626, 45 + 10 / 111195];

function mini(edgeProps: object, connectorProps: object): VenueCollection {
  const level = (id: string, ordinal: number): unknown => ({
    type: 'Feature',
    geometry: { type: 'Polygon', coordinates: [[at(0), at(100), [at(100)[0], 45.001], [at(0)[0], 45.001], at(0)]] },
    properties: { kind: 'level', id, ordinal, name: id, shortName: id },
  });
  const node = (id: string, levelId: string, x: number): unknown => ({
    type: 'Feature', geometry: { type: 'Point', coordinates: at(x) }, properties: { kind: 'node', id, levelId },
  });
  return {
    type: 'FeatureCollection',
    wayfind: { schema: 1, id: 't', name: 't' },
    features: [
      level('l1', 0), level('l2', 1), node('a', 'l1', 0), node('b', 'l1', 20), node('c', 'l2', 20),
      { type: 'Feature', geometry: { type: 'LineString', coordinates: [at(0), at(20)] }, properties: { kind: 'edge', id: 'e1', from: 'a', to: 'b', ...edgeProps } },
      { type: 'Feature', geometry: null, properties: { kind: 'connector', id: 'k', type: 'escalator', nodeIds: ['b', 'c'], ...connectorProps } },
    ],
  } as unknown as VenueCollection;
}

describe('graph', () => {
  it('graph: oneway edge has one arc; default edge has two', () => {
    const oneway = buildGraph(parseVenue(mini({ oneway: true }, {})));
    expect(oneway.arcsFrom.get('a')?.filter((a) => a.edgeId === 'e1')).toHaveLength(1);
    expect(oneway.arcsFrom.get('b')?.filter((a) => a.edgeId === 'e1') ?? []).toHaveLength(0);
    const both = buildGraph(parseVenue(mini({}, {})));
    expect(both.arcsFrom.get('a')).toHaveLength(1);
    const back = both.arcsFrom.get('b')?.find((a) => a.edgeId === 'e1');
    expect(back).toMatchObject({ to: 'a', reversed: true, stepFree: true });
    expect(back?.costS).toBeCloseTo(back!.lengthM / 1.2, 9);
  });

  it('graph: up-only escalator has no downward arc', () => {
    const graph = buildGraph(parseVenue(mini({}, { direction: 'up' })));
    expect(graph.arcsFrom.get('b')?.some((a) => a.connectorId === 'k' && a.to === 'c')).toBe(true);
    expect(graph.arcsFrom.get('c') ?? []).toHaveLength(0);
    const down = buildGraph(parseVenue(mini({}, { direction: 'down' })));
    expect(down.arcsFrom.get('b')?.some((a) => a.connectorId === 'k')).toBe(false);
    expect(down.arcsFrom.get('c')).toHaveLength(1);
  });

  it('graph: costFactor scales cost and arcs are sorted by destination', () => {
    const graph = buildGraph(parseVenue(mini({ costFactor: 2 }, { costS: 7, accessible: false })));
    const arc = graph.arcsFrom.get('a')![0]!;
    expect(arc.costS).toBeCloseTo((arc.lengthM / 1.2) * 2, 9);
    const fromB = graph.arcsFrom.get('b')!;
    expect(fromB.map((a) => a.to)).toEqual(['a', 'c']);
    expect(fromB[1]).toMatchObject({ costS: 7, lengthM: 0, stepFree: false });
    const mall = buildGraph(parseVenue(harbourMall));
    for (const list of mall.arcsFrom.values()) {
      expect(list.map((a) => a.to)).toEqual(list.map((a) => a.to).sort());
    }
  });
});
