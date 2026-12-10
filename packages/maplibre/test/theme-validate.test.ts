import { describe, expect, it } from 'vitest';
import { createTheme, darkTheme, highContrastTheme, lightTheme, validateTheme } from '../src/theme/index.js';

describe('built-in themes', () => {
  it.each([lightTheme, darkTheme, highContrastTheme])('$name passes validateTheme', (theme) => {
    expect(validateTheme(theme)).toEqual([]);
  });

  it('flags a deliberately bad theme with the criterion ids', () => {
    const bad = createTheme(lightTheme, {
      color: {
        label: { text: '#c8c8c8' },
        unit: { selected: '#f6f7f9', byCategory: { unit: '#f5bb90', restroom: '#f5bb92', other: '#20a020' } },
        route: { line: '#f0f0f0', casing: '#f6f7f9' },
      },
    });
    const criteria = new Set(validateTheme(bad).map((v) => v.criterion));
    expect(criteria).toEqual(new Set(['C6', 'C7', 'C8']));
  });
});
