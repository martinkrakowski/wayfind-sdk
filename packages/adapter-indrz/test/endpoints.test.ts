import { describe, expect, it } from 'vitest';
import { directionsPath } from '../src/endpoints.js';

describe('endpoints', () => {
  it('space to space, default and accessible', () => {
    const a = { kind: 'space', id: 12 } as const;
    const b = { kind: 'space', id: 34 } as const;
    expect(directionsPath(a, b, false)).toBe('directions/space=12&space=34&type=0/');
    expect(directionsPath(a, b, true)).toBe('directions/space=12&space=34&type=1/');
  });

  it('poi to poi', () => {
    expect(directionsPath({ kind: 'poi', id: 1 }, { kind: 'poi', id: 2 }, false)).toBe('directions/poi=1&poi=2&type=0/');
  });

  it('space to poi and its reversed form', () => {
    const space = { kind: 'space', id: 5 } as const;
    const poi = { kind: 'poi', id: 6 } as const;
    expect(directionsPath(space, poi, false)).toBe('directions/space=5&poi=6&type=0/');
    expect(directionsPath(poi, space, true)).toBe('directions/space=5&poi=6&reversed=true&type=1/');
  });

  it('poi to a point uses the xyz form, reversed when the point comes first', () => {
    const poi = { kind: 'poi', id: 3 } as const;
    const point = { kind: 'xyz', x: 1.5, y: 2, floorNum: 1 } as const;
    expect(directionsPath(poi, point, false)).toBe('directions/poi=3&xyz=1.50,2.00,1.0&type=0/');
    expect(directionsPath(point, poi, false)).toBe('directions/poi=3&xyz=1.50,2.00,1.0&reversed=true&type=0/');
  });

  it('point to point formats two decimals and the floor', () => {
    const a = { kind: 'xyz', x: 1234.5678, y: 8765.4321, floorNum: 2 } as const;
    const b = { kind: 'xyz', x: 10, y: 20.006, floorNum: 1 } as const;
    expect(directionsPath(a, b, false)).toBe('directions/1234.57,8765.43,2&10.00,20.01,1&0/');
  });

  it('a space next to a bare point has a form of its own', () => {
    const space = { kind: 'space', id: 1 } as const;
    const point = { kind: 'xyz', x: 0, y: 0, floorNum: 1 } as const;
    expect(directionsPath(space, point, false)).toBe('directions/space=1&xyz=0.00,0.00,1.0&type=0/');
    expect(directionsPath(point, space, true)).toBe('directions/space=1&xyz=0.00,0.00,1.0&reversed=true&type=1/');
  });

  it('never sends reversed=false, which the server reads as reversed', () => {
    const space = { kind: 'space', id: 5 } as const;
    const poi = { kind: 'poi', id: 6 } as const;
    expect(directionsPath(space, poi, false)).not.toContain('reversed');
  });
});
