import { describe, expect, it } from 'vitest';
import { MinHeap } from '../src/heap.js';

describe('heap', () => {
  it('heap: pops in ascending order with stable ties', () => {
    const heap = new MinHeap<string>();
    const input: [string, number][] = [['d', 4], ['a1', 1], ['c', 3], ['a2', 1], ['b', 2], ['a3', 1], ['c2', 3]];
    for (const [item, priority] of input) heap.push(item, priority);
    expect(heap.size).toBe(7);
    const out: string[] = [];
    for (let x = heap.pop(); x !== undefined; x = heap.pop()) out.push(x);
    expect(out).toEqual(['a1', 'a2', 'a3', 'b', 'c', 'c2', 'd']);
    expect(heap.size).toBe(0);
    expect(heap.pop()).toBeUndefined();
  });

  it('heap: sorts many random priorities', () => {
    const heap = new MinHeap<number>();
    let seed = 7;
    const values: number[] = [];
    for (let i = 0; i < 500; i++) {
      seed = (seed * 16807) % 2147483647;
      values.push(seed % 1000);
      heap.push(seed % 1000, seed % 1000);
    }
    const out: number[] = [];
    for (let x = heap.pop(); x !== undefined; x = heap.pop()) out.push(x);
    expect(out).toEqual(values.sort((a, b) => a - b));
  });
});
