import { describe, expect, it } from 'vitest';
import { validateVenue, type IssueCode, type ValidationReport } from '@wayfind-sdk/core';

const O = [-30, 45];
const at = (x: number, y: number): number[] => [O[0]! + x / 78626, O[1]! + y / 111195];
const rect = (x0: number, y0: number, x1: number, y1: number): number[][] =>
  [at(x0, y0), at(x1, y0), at(x1, y1), at(x0, y1), at(x0, y0)];
const poly = (x0: number): object => ({ type: 'Polygon', coordinates: [rect(x0, 0, x0 + 20, 20)] });
const point = (x: number): object => ({ type: 'Point', coordinates: at(x, 10) });
const feature = (geometry: unknown, properties: object): unknown => ({ type: 'Feature', geometry, properties });

const level = (id: string, ordinal: number): unknown =>
  feature({ type: 'Polygon', coordinates: [rect(0, 0, 100, 60)] }, { kind: 'level', id, ordinal, name: id, shortName: id });
const space = (id: string, levelId = 'l1', category = 'unit'): unknown => feature(poly(0), { kind: 'space', id, levelId, category });
const node = (id: string, levelId = 'l1', x = 10, extra: object = {}): unknown =>
  feature(point(x), { kind: 'node', id, levelId, ...extra });
const edge = (id: string, from: string, to: string, coords: number[][]): unknown =>
  feature({ type: 'LineString', coordinates: coords }, { kind: 'edge', id, from, to });
const connector = (id: string, nodeIds: string[]): unknown =>
  feature(null, { kind: 'connector', id, type: 'stairs', nodeIds });

const venue = (features: unknown[], meta: object = {}): unknown => ({
  type: 'FeatureCollection',
  wayfind: { schema: 1, id: 'v', name: 'V', ...meta },
  features,
});

const codes = (report: ValidationReport, severity?: 'error' | 'warning'): IssueCode[] =>
  report.issues.filter((i) => severity === undefined || i.severity === severity).map((i) => i.code);

describe('validate', () => {
  it('validate: a clean venue has no issues', () => {
    const report = validateVenue(
      venue([
        level('l1', 0), space('s1'), node('n1', 'l1', 10, { spaceId: 's1' }), node('n2', 'l1', 30),
        edge('e1', 'n1', 'n2', [at(10, 10), at(30, 10)]),
      ]),
    );
    expect(report).toEqual({ ok: true, issues: [] });
  });

  it('validate: rejects non-collections and bad meta without throwing', () => {
    for (const input of [null, 42, 'x', [], {}, { type: 'FeatureCollection' }]) {
      expect(validateVenue(input)).toMatchObject({ ok: false });
      expect(codes(validateVenue(input))).toEqual(['not-a-feature-collection']);
    }
    expect(codes(validateVenue({ type: 'FeatureCollection', features: [] }))).toContain('missing-meta');
    const v2 = validateVenue({ type: 'FeatureCollection', wayfind: { schema: 2, id: 'v', name: 'V' }, features: [] });
    expect(codes(v2)).toContain('unsupported-schema');
    expect(codes(validateVenue(venue([], { name: 5 })))).toContain('invalid-property');
    expect(codes(validateVenue(venue([level('l1', 0)], { defaultLevelId: 'zz' })))).toEqual(['dangling-reference']);
  });

  it('validate: reports every issue, not just the first', () => {
    const report = validateVenue(
      venue([
        'nope',
        feature(null, { kind: 'mystery', id: 'm' }),
        feature(null, { id: 'no-kind' }),
        feature(null, { kind: 'level' }),
        level('l1', 0),
        level('l2', 0),
        feature(point(1), { kind: 'space', id: 'bad-space', levelId: 'l1', category: 'dungeon' }),
        feature({ type: 'Polygon', coordinates: [[[0, 0], [1, 1]]] }, { kind: 'space', id: 'bad-geom', levelId: 'l1', category: 'unit' }),
        feature(null, { kind: 'space', id: 'null-geom', levelId: 'l1', category: 'unit' }),
        feature({ type: 'Point', coordinates: [500, 0] }, { kind: 'node', id: 'far', levelId: 'l1' }),
        feature(point(1), { kind: 'node', id: 'no-level' }),
      ]),
    );
    expect(report.ok).toBe(false);
    const errors = codes(report, 'error');
    for (const code of [
      'invalid-feature', 'unknown-kind', 'missing-property', 'duplicate-ordinal',
      'invalid-property', 'invalid-geometry',
    ] as IssueCode[]) {
      expect(errors).toContain(code);
    }
    expect(errors.filter((c) => c === 'invalid-geometry')).toHaveLength(4);
  });

  it('validate: no-levels', () => {
    expect(codes(validateVenue(venue([])))).toEqual(['no-levels']);
  });

  it('validate: duplicate-id across kinds', () => {
    const report = validateVenue(venue([level('x', 0), space('x', 'x')]));
    const dup = report.issues.filter((i) => i.code === 'duplicate-id');
    expect(dup).toHaveLength(1);
    expect(dup[0]).toMatchObject({ severity: 'error', featureId: 'x' });
    expect(report.ok).toBe(false);
  });

  it('validate: dangling-reference for each reference field', () => {
    const report = validateVenue(
      venue(
        [
          level('l1', 0),
          space('s1', 'ghost-level'),
          feature(point(5), { kind: 'opening', id: 'op', levelId: 'ghost-level2', spaceIds: ['ghost-space'] }),
          feature(null, { kind: 'occupant', id: 'oc', name: 'O', categories: [], spaceIds: ['ghost-space2'] }),
          node('n1', 'l1', 10, { spaceId: 'ghost-space3', openingId: 'ghost-opening' }),
          edge('e1', 'ghost-from', 'ghost-to', [at(10, 10), at(20, 10)]),
          connector('c1', ['ghost-n1', 'ghost-n2']),
          feature(point(5), { kind: 'poi', id: 'p', levelId: 'ghost-level3', name: 'P', categories: [], spaceId: 'ghost-space4' }),
          feature(point(5), { kind: 'node', id: 'wrong-kind', levelId: 's1' }),
        ],
        { defaultLevelId: 'ghost-default' },
      ),
    );
    const dangling = report.issues.filter((i) => i.code === 'dangling-reference').map((i) => i.message).join('\n');
    for (const ghost of [
      'ghost-level"', 'ghost-level2', 'ghost-space"', 'ghost-space2', 'ghost-space3', 'ghost-opening',
      'ghost-from', 'ghost-to', 'ghost-n1', 'ghost-n2', 'ghost-level3', 'ghost-space4', 'ghost-default', 'not a level',
    ]) {
      expect(dangling).toContain(ghost);
    }
  });

  it('validate: edge-endpoint-mismatch beyond 0.1 m', () => {
    const base = [level('l1', 0), node('n1', 'l1', 10), node('n2', 'l1', 30)];
    const ok = validateVenue(venue([...base, edge('e', 'n1', 'n2', [at(10.05, 10), at(30, 10)])]));
    expect(codes(ok, 'error')).toEqual([]);
    const bad = validateVenue(venue([...base, edge('e', 'n1', 'n2', [at(10, 10), at(30.5, 10)])]));
    expect(codes(bad, 'error')).toEqual(['edge-endpoint-mismatch']);
    const bothBad = validateVenue(venue([...base, edge('e', 'n1', 'n2', [at(11, 10), at(31, 10)])]));
    expect(codes(bothBad, 'error')).toEqual(['edge-endpoint-mismatch', 'edge-endpoint-mismatch']);
  });

  it('validate: edge-crosses-levels', () => {
    const report = validateVenue(
      venue([level('l1', 0), level('l2', 1), node('n1', 'l1', 10), node('n2', 'l2', 30), edge('e', 'n1', 'n2', [at(10, 10), at(30, 10)])]),
    );
    expect(codes(report, 'error')).toEqual(['edge-crosses-levels']);
  });

  it('validate: connector-levels when two nodes share a level', () => {
    const levels = [level('l1', 0), level('l2', 1)];
    const same = validateVenue(venue([...levels, node('a', 'l1'), node('b', 'l1', 20), connector('c', ['a', 'b'])]));
    expect(codes(same, 'error')).toEqual(['connector-levels']);
    const single = validateVenue(venue([...levels, node('a', 'l1'), connector('c', ['a'])]));
    expect(codes(single, 'error')).toEqual(['connector-levels']);
    const fine = validateVenue(venue([...levels, node('a', 'l1'), node('b', 'l2'), connector('c', ['a', 'b'])]));
    expect(codes(fine)).toEqual([]);
  });

  it('validate: unknown property is a warning and ok stays true', () => {
    const report = validateVenue(
      venue([
        feature({ type: 'Polygon', coordinates: [rect(0, 0, 100, 60)] }, { kind: 'level', id: 'l1', ordinal: 0, name: 'L', shortName: 'L', colour: 'red', ext: { any: 1 } }),
      ], { mystery: true }),
    );
    expect(report.ok).toBe(true);
    expect(report.issues.map((i) => [i.severity, i.code])).toEqual([
      ['warning', 'unknown-property'],
      ['warning', 'unknown-property'],
    ]);
  });

  it('validate: warns about unreachable nodes and unserved spaces', () => {
    const report = validateVenue(
      venue([level('l1', 0), space('shop'), space('hall', 'l1', 'walkway'), space('wc', 'l1', 'restroom'), node('lonely', 'l1', 10, { spaceId: 'wc' })]),
    );
    expect(report.ok).toBe(true);
    const warned = report.issues.map((i) => `${i.code}:${i.featureId}`).sort();
    expect(warned).toEqual(['space-without-node:shop', 'unreachable-node:lonely']);
  });

  it('validate: pois are checked for level and space references', () => {
    const good = feature(point(5), { kind: 'poi', id: 'p', levelId: 'l1', name: { en: 'P' }, categories: ['x'], spaceId: 's1' });
    expect(validateVenue(venue([level('l1', 0), space('s1', 'l1', 'walkway'), good])).issues).toEqual([]);
    const bad = feature(point(5), { kind: 'poi', id: 'p', levelId: 'nope', name: 'P', categories: [], spaceId: 'nope2' });
    const report = validateVenue(venue([level('l1', 0), bad]));
    expect(codes(report, 'error')).toEqual(['dangling-reference', 'dangling-reference']);
    const noName = feature(point(5), { kind: 'poi', id: 'p', levelId: 'l1', categories: [] });
    expect(codes(validateVenue(venue([level('l1', 0), noName])), 'error')).toEqual(['missing-property']);
  });

  it('validate: a venue with only pois and no graph is valid', () => {
    const poi = feature(point(5), { kind: 'poi', id: 'p', levelId: 'l1', name: 'P', categories: [] });
    expect(validateVenue(venue([level('l1', 0), poi]))).toEqual({ ok: true, issues: [] });
  });
});
