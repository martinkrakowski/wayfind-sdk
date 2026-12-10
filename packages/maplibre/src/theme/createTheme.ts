import { lightTheme } from './light.js';
import type { DeepPartial, WayfindTheme } from './types.js';

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function merge(base: unknown, patch: unknown): unknown {
  if (!isPlainObject(base) || !isPlainObject(patch)) return patch === undefined ? base : patch;
  const out: Record<string, unknown> = { ...base };
  for (const [key, value] of Object.entries(patch)) {
    if (value !== undefined) out[key] = merge(base[key], value);
  }
  return out;
}

/** Deep-merge overrides over a base theme. Arrays and tuples are replaced whole. Inputs are not mutated. */
export function createTheme(base: WayfindTheme, overrides: DeepPartial<WayfindTheme> = {}): WayfindTheme {
  return merge(structuredClone(base), overrides) as WayfindTheme;
}

/** CSS custom property to theme path. A host app sets these on any ancestor of the map. */
const CSS_VARIABLES: ReadonlyArray<readonly [string, readonly string[]]> = [
  ['--wf-background', ['color', 'background']],
  ['--wf-floor', ['color', 'floor']],
  ['--wf-floor-edge', ['color', 'floorEdge']],
  ['--wf-unit', ['color', 'unit', 'byCategory', 'unit']],
  ['--wf-unit-restroom', ['color', 'unit', 'byCategory', 'restroom']],
  ['--wf-unit-other', ['color', 'unit', 'byCategory', 'other']],
  ['--wf-unit-nonpublic', ['color', 'unit', 'byCategory', 'nonpublic']],
  ['--wf-walkway', ['color', 'unit', 'byCategory', 'walkway']],
  ['--wf-parking', ['color', 'unit', 'byCategory', 'parking']],
  ['--wf-selected', ['color', 'unit', 'selected']],
  ['--wf-focus-ring', ['color', 'unit', 'focusRing']],
  ['--wf-label-text', ['color', 'label', 'text']],
  ['--wf-label-halo', ['color', 'label', 'halo']],
  ['--wf-route', ['color', 'route', 'line']],
  ['--wf-route-casing', ['color', 'route', 'casing']],
];

function setPath(target: Record<string, unknown>, path: readonly string[], value: string): void {
  let cursor = target;
  for (const key of path.slice(0, -1)) {
    const next = cursor[key];
    if (isPlainObject(next)) {
      cursor = next;
    } else {
      const created: Record<string, unknown> = {};
      cursor[key] = created;
      cursor = created;
    }
  }
  const last = path.at(-1);
  if (last !== undefined) cursor[last] = value;
}

/**
 * Read a host app's `--wf-*` CSS custom properties from `element` and lay them over `base`.
 * Missing or empty variables keep the base value. Values must be `#rgb` or `#rrggbb`.
 */
export function themeFromCssVariables(element: Element, base: WayfindTheme = lightTheme): WayfindTheme {
  const style = getComputedStyle(element);
  const overrides: Record<string, unknown> = {};
  for (const [name, path] of CSS_VARIABLES) {
    const value = style.getPropertyValue(name).trim();
    if (value) setPath(overrides, path, value);
  }
  return createTheme(base, overrides as DeepPartial<WayfindTheme>);
}
