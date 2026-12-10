/// <reference types="node" />
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import type { LngLat, VenueFeature } from '@wayfind-sdk/core';
import { HARBOUR_MALL_ORIGIN, harbourMall, localToLngLat } from '../src/index.js';

const features = harbourMall.features;
const ofKind = (kind: VenueFeature['properties']['kind']): VenueFeature[] =>
  features.filter((f) => f.properties.kind === kind);
const idOf = (f: VenueFeature): string => f.properties.id;
const ids = (kind: VenueFeature['properties']['kind']): Set<string> => new Set(ofKind(kind).map(idOf));
const nodes = (): Map<string, VenueFeature> => new Map(ofKind('node').map((f) => [idOf(f), f]));

const GEOJSON_PATH = fileURLToPath(new URL('../venues/harbour-mall.venue.geojson', import.meta.url));
const R = 6371008.8;
const distM = (a: LngLat, b: LngLat): number => {
  const dLat = ((b[1] - a[1]) * Math.PI) / 180;
  const dLng = ((b[0] - a[0]) * Math.PI) / 180;
  return R * Math.hypot(dLat, dLng * Math.cos((a[1] * Math.PI) / 180));
};

describe('fixture', () => {
  it('has the expected count of each kind', () => {
    const counts = {
      level: ofKind('level').length,
      space: ofKind('space').length,
      opening: ofKind('opening').length,
      occupant: ofKind('occupant').length,
      node: ofKind('node').length,
      edge: ofKind('edge').length,
      connector: ofKind('connector').length,
    };
    expect(counts).toEqual({ level: 2, space: 21, opening: 20, occupant: 15, node: 39, edge: 37, connector: 4 });
    expect(features).toHaveLength(138);
  });

  it('ids are unique', () => {
    const all = features.map(idOf);
    expect(new Set(all).size).toBe(all.length);
  });

  it('every reference resolves', () => {
    const levels = ids('level');
    const spaces = ids('space');
    const openings = ids('opening');
    const nodeIds = ids('node');
    const missing: string[] = [];
    const need = (set: Set<string>, ref: string | undefined, from: string): void => {
      if (ref !== undefined && !set.has(ref)) missing.push(`${from} -> ${ref}`);
    };
    expect(features.find((f) => f.properties.kind === 'level' && f.properties.id === harbourMall.wayfind.defaultLevelId)).toBeDefined();
    for (const f of features) {
      const p = f.properties;
      if (p.kind === 'space') need(levels, p.levelId, p.id);
      if (p.kind === 'opening') {
        need(levels, p.levelId, p.id);
        for (const s of p.spaceIds) need(spaces, s, p.id);
      }
      if (p.kind === 'occupant') for (const s of p.spaceIds) need(spaces, s, p.id);
      if (p.kind === 'node') {
        need(levels, p.levelId, p.id);
        need(spaces, p.spaceId, p.id);
        need(openings, p.openingId, p.id);
      }
      if (p.kind === 'edge') {
        need(nodeIds, p.from, p.id);
        need(nodeIds, p.to, p.id);
      }
      if (p.kind === 'connector') for (const n of p.nodeIds) need(nodeIds, n, p.id);
    }
    expect(missing).toEqual([]);
  });

  it("every edge starts and ends on its nodes' coordinates", () => {
    const byId = nodes();
    for (const f of ofKind('edge')) {
      if (f.properties.kind !== 'edge' || f.geometry?.type !== 'LineString') throw new Error('not an edge');
      const coords = f.geometry.coordinates;
      expect(coords).toHaveLength(2);
      const from = byId.get(f.properties.from);
      const to = byId.get(f.properties.to);
      if (from?.geometry?.type !== 'Point' || to?.geometry?.type !== 'Point') throw new Error('bad node');
      expect(coords[0]).toEqual(from.geometry.coordinates);
      expect(coords[1]).toEqual(to.geometry.coordinates);
    }
  });

  it('connector nodes are on different levels', () => {
    const byId = nodes();
    for (const f of ofKind('connector')) {
      if (f.properties.kind !== 'connector') throw new Error('not a connector');
      const levels = f.properties.nodeIds.map((n) => {
        const p = byId.get(n)?.properties;
        return p?.kind === 'node' ? p.levelId : undefined;
      });
      expect(new Set(levels).size).toBe(levels.length);
      expect(levels).toHaveLength(2);
    }
  });

  it('l1-s6 has no node and no opening', () => {
    const spaceRefs = features.filter((f) => {
      const p = f.properties;
      return (p.kind === 'node' && p.spaceId === 'l1-s6') || (p.kind === 'opening' && p.spaceIds.includes('l1-s6'));
    });
    expect(spaceRefs).toEqual([]);
  });

  it('only the edge into l1-n6 is marked inaccessible', () => {
    const bad = ofKind('edge').filter((f) => f.properties.kind === 'edge' && f.properties.accessible === false);
    expect(bad.map(idOf)).toEqual(['e-n-l1-n6--n1-c-110']);
  });

  it('localToLngLat round-trips 100 m east and north within 1 cm', () => {
    const [lng, lat] = localToLngLat(HARBOUR_MALL_ORIGIN, 100, 100);
    const east = distM(HARBOUR_MALL_ORIGIN, [lng, HARBOUR_MALL_ORIGIN[1]]);
    const north = distM(HARBOUR_MALL_ORIGIN, [HARBOUR_MALL_ORIGIN[0], lat]);
    expect(Math.abs(east - 100)).toBeLessThan(0.01);
    expect(Math.abs(north - 100)).toBeLessThan(0.01);
  });

  it('localToLngLat with a bearing turns the grid clockwise and keeps distances', () => {
    const o: LngLat = [-79.468, 43.7427];
    const [e0, n0] = localToLngLat(o, 0, 0, 90);
    expect([e0, n0]).toEqual(o);
    // Bearing 90: local +y points east, local +x points south.
    const y = localToLngLat(o, 0, 100, 90);
    expect(Math.abs(distM(o, y) - 100)).toBeLessThan(0.01);
    expect(y[0]).toBeGreaterThan(o[0]);
    expect(Math.abs(y[1] - o[1])).toBeLessThan(1e-6);
    const x = localToLngLat(o, 100, 0, 90);
    expect(x[1]).toBeLessThan(o[1]);
    expect(Math.abs(distM(o, x) - 100)).toBeLessThan(0.01);
    expect(localToLngLat(o, 30, 40, 0)).toEqual(localToLngLat(o, 30, 40));
    expect(localToLngLat(o, 30, 40, 360)).toEqual(localToLngLat(o, 30, 40));
  });

  it('geojson file on disk matches the module', () => {
    const text = `${JSON.stringify(harbourMall, null, 2)}\n`;
    if (process.env.UPDATE_FIXTURE === '1') writeFileSync(GEOJSON_PATH, text);
    expect(readFileSync(GEOJSON_PATH, 'utf8')).toBe(text);
  });
});
