// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createTheme, darkTheme, highContrastTheme, lightTheme, resolveWayfindTheme, themeFromCssVariables } from '../src/theme/index.js';

describe('createTheme', () => {
  it('deep-merges without mutating the base', () => {
    const snapshot = structuredClone(lightTheme);
    const theme = createTheme(lightTheme, { color: { unit: { byCategory: { unit: '#112233' } } }, elevation: { unitHeight: 4 } });
    expect(theme.color.unit.byCategory.unit).toBe('#112233');
    expect(theme.color.unit.byCategory.restroom).toBe(lightTheme.color.unit.byCategory.restroom);
    expect(theme.elevation.unitHeight).toBe(4);
    expect(theme.elevation.rimWidth).toBe(lightTheme.elevation.rimWidth);
    expect(lightTheme).toEqual(snapshot);
  });

  it('replaces arrays and tuples whole and lets wall switch between forms', () => {
    const theme = createTheme(lightTheme, { light: { position: [1, 2, 3] }, color: { unit: { wall: '#222222' } } });
    expect(theme.light.position).toEqual([1, 2, 3]);
    expect(theme.color.unit.wall).toBe('#222222');
  });
});

describe('themeFromCssVariables', () => {
  it('reads --wf-* properties and keeps the base for the rest', () => {
    const element = document.createElement('div');
    element.style.setProperty('--wf-floor', '#102030');
    element.style.setProperty('--wf-unit', '#a1b2c3');
    document.body.append(element);
    const theme = themeFromCssVariables(element, lightTheme);
    expect(theme.color.floor).toBe('#102030');
    expect(theme.color.unit.byCategory.unit).toBe('#a1b2c3');
    expect(theme.color.background).toBe(lightTheme.color.background);
    element.remove();
  });
});

describe('resolveWayfindTheme', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('maps names and passes objects through', () => {
    expect(resolveWayfindTheme('light')).toBe(lightTheme);
    expect(resolveWayfindTheme('dark')).toBe(darkTheme);
    expect(resolveWayfindTheme('high-contrast')).toBe(highContrastTheme);
    expect(resolveWayfindTheme(darkTheme)).toBe(darkTheme);
  });

  it('auto follows prefers-contrast, then prefers-color-scheme', () => {
    const stub = (matching: string[]): void => {
      vi.stubGlobal('matchMedia', (query: string) => ({ matches: matching.includes(query) }));
    };
    stub([]);
    expect(resolveWayfindTheme('auto')).toBe(lightTheme);
    stub(['(prefers-color-scheme: dark)']);
    expect(resolveWayfindTheme()).toBe(darkTheme);
    stub(['(prefers-color-scheme: dark)', '(prefers-contrast: more)']);
    expect(resolveWayfindTheme('auto')).toBe(highContrastTheme);
  });
});
