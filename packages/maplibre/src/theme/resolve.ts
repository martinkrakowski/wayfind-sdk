import { darkTheme } from './dark.js';
import { highContrastTheme } from './highContrast.js';
import { lightTheme } from './light.js';
import type { ThemeInput, WayfindTheme } from './types.js';

function matches(query: string): boolean {
  return globalThis.matchMedia?.(query).matches === true;
}

/** Turn a theme name or object into a theme. `auto` follows `prefers-contrast` then `prefers-color-scheme`. */
export function resolveWayfindTheme(input: ThemeInput = 'auto'): WayfindTheme {
  if (typeof input === 'object') return input;
  switch (input) {
    case 'light':
      return lightTheme;
    case 'dark':
      return darkTheme;
    case 'high-contrast':
      return highContrastTheme;
    default:
      if (matches('(prefers-contrast: more)')) return highContrastTheme;
      return matches('(prefers-color-scheme: dark)') ? darkTheme : lightTheme;
  }
}
