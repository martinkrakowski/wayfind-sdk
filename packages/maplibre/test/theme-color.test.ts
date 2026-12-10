import { describe, expect, it } from 'vitest';
import { contrast, darken, deltaE, luminance, mix, parseColor, simulateDeficiency, subtract, toHex, toLab } from '../src/theme/color.js';

describe('colour maths', () => {
  it('parses short and long hex and rejects the rest', () => {
    expect(parseColor('#fff')).toEqual([255, 255, 255]);
    expect(parseColor('#0b4fd0')).toEqual([11, 79, 208]);
    expect(() => parseColor('rgb(1,2,3)')).toThrow(/Unsupported colour/);
    expect(toHex([11, 79, 208.4])).toBe('#0b4fd0');
  });

  it('matches known WCAG values', () => {
    expect(luminance([255, 255, 255])).toBeCloseTo(1, 6);
    expect(contrast('#000000', '#ffffff')).toBeCloseTo(21, 5);
    expect(contrast('#767676', '#ffffff')).toBeCloseTo(4.54, 2);
    expect(contrast('#ffffff', '#767676')).toBeCloseTo(contrast('#767676', '#ffffff'), 10);
  });

  it('matches known CIELAB values', () => {
    const [l, a, b] = toLab([255, 0, 0]);
    expect(l).toBeCloseTo(53.24, 1);
    expect(a).toBeCloseTo(80.09, 1);
    expect(b).toBeCloseTo(67.2, 1);
    expect(toLab([255, 255, 255])[0]).toBeCloseTo(100, 1);
  });

  it('computes delta E', () => {
    expect(deltaE('#336699', '#336699')).toBe(0);
    expect(deltaE('#000000', '#ffffff')).toBeCloseTo(100, 1);
  });

  it('mixes, darkens and subtracts', () => {
    expect(mix('#000000', '#ffffff', 0.5)).toBe('#808080');
    expect(darken('#808080', 0.5)).toBe('#404040');
    expect(subtract('#101010', 40)).toBe('#000000');
  });

  it('simulates red-green deficiency: neutrals stay, red and green converge', () => {
    const grey = simulateDeficiency([128, 128, 128], 'deuteranopia');
    for (const channel of grey) expect(Math.abs(channel - 128)).toBeLessThan(3);
    const red = simulateDeficiency([255, 0, 0], 'protanopia');
    const green = simulateDeficiency([0, 160, 0], 'protanopia');
    expect(deltaE(red, green)).toBeLessThan(deltaE([255, 0, 0], [0, 160, 0]));
  });
});
