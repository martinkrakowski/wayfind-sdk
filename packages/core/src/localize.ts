import type { LocalizedString } from './types.js';

function pick(map: { readonly [locale: string]: string }, key: string): string | undefined {
  return Object.hasOwn(map, key) ? map[key] : undefined;
}

function candidates(locales: readonly string[]): string[] {
  const out: string[] = [];
  for (const locale of locales) {
    out.push(locale);
    const dash = locale.indexOf('-');
    if (dash > 0) out.push(locale.slice(0, dash));
  }
  out.push('en');
  return out;
}

/**
 * Resolves a localised string. A plain string returns itself. For a map, tries each requested locale
 * exactly, then each one's language part, then `en`, then the first key in insertion order.
 */
export function localize(value: LocalizedString | undefined, locales: readonly string[] = []): string | undefined {
  if (value === undefined || typeof value === 'string') return value;
  for (const key of candidates(locales)) {
    const found = pick(value, key);
    if (found !== undefined) return found;
  }
  const first = Object.keys(value)[0];
  return first === undefined ? undefined : pick(value, first);
}
