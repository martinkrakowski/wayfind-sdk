import { CATEGORIES, EXTRUDED_CATEGORIES } from './categories.js';
import { contrast, deltaE, parseColor, simulateDeficiency, toLab } from './color.js';
import type { VisionDeficiency } from './color.js';
import type { SpaceCategory } from '@wayfind-sdk/core';
import type { ThemeViolation, WayfindTheme } from './types.js';

export const MIN_LABEL_CONTRAST = 4.5;
export const MIN_NON_TEXT_CONTRAST = 3;
export const MAX_LIGHTNESS_SPREAD = 6;
export const MIN_CATEGORY_DELTA_E = 10;

type Check = (theme: WayfindTheme, out: ThemeViolation[]) => void;

function surfaces(theme: WayfindTheme): Array<[string, string]> {
  const roofs = CATEGORIES.map((c): [string, string] => [`${c} roof`, theme.color.unit.byCategory[c]]);
  return [['floor', theme.color.floor], ...roofs];
}

function checkLabels(theme: WayfindTheme, out: ThemeViolation[]): void {
  const { label, unit } = theme.color;
  for (const category of EXTRUDED_CATEGORIES) {
    const ratio = contrast(label.text, unit.byCategory[category]);
    if (ratio < MIN_LABEL_CONTRAST) {
      out.push({ criterion: 'C6', message: `label text on the ${category} roof is ${ratio.toFixed(2)}:1, needs ${MIN_LABEL_CONTRAST}:1` });
    }
  }
  const selected = contrast(label.onSelected, unit.selected);
  if (selected < MIN_LABEL_CONTRAST) {
    out.push({ criterion: 'C6', message: `label text on the selected roof is ${selected.toFixed(2)}:1, needs ${MIN_LABEL_CONTRAST}:1` });
  }
}

function checkSurface(name: string, color: string, theme: WayfindTheme, out: ThemeViolation[], casing?: string): void {
  for (const [surface, surfaceColor] of surfaces(theme)) {
    const direct = contrast(color, surfaceColor);
    if (direct >= MIN_NON_TEXT_CONTRAST) continue;
    const casingOk = casing !== undefined && contrast(casing, surfaceColor) >= MIN_NON_TEXT_CONTRAST && contrast(color, casing) >= MIN_NON_TEXT_CONTRAST;
    if (!casingOk) {
      out.push({ criterion: 'C7', message: `${name} on the ${surface} is ${direct.toFixed(2)}:1, needs ${MIN_NON_TEXT_CONTRAST}:1 or a casing that is` });
    }
  }
}

function checkNonText(theme: WayfindTheme, out: ThemeViolation[]): void {
  const { route, marker, unit } = theme.color;
  checkSurface('route line', route.line, theme, out, route.casing);
  checkSurface('"you are here" marker', marker.here, theme, out, marker.hereRing);
  checkSurface('focus ring', unit.focusRing, theme, out);
  checkSurface('selected state', unit.selected, theme, out);
}

function checkLightnessBand(theme: WayfindTheme, out: ThemeViolation[]): void {
  const values = EXTRUDED_CATEGORIES.map((c) => toLab(parseColor(theme.color.unit.byCategory[c]))[0]);
  const spread = Math.max(...values) - Math.min(...values);
  if (spread > MAX_LIGHTNESS_SPREAD) {
    out.push({ criterion: 'C8', message: `block roofs span ${spread.toFixed(1)} L*, the band is ${MAX_LIGHTNESS_SPREAD}` });
  }
}

function simulated(color: string, kind: VisionDeficiency | undefined): ReturnType<typeof parseColor> {
  const rgb = parseColor(color);
  return kind === undefined ? rgb : simulateDeficiency(rgb, kind);
}

function categoryPairs(): Array<[SpaceCategory, SpaceCategory]> {
  const pairs: Array<[SpaceCategory, SpaceCategory]> = [];
  CATEGORIES.forEach((a, i) => {
    for (const b of CATEGORIES.slice(i + 1)) pairs.push([a, b]);
  });
  return pairs;
}

function separationMessage(a: string, b: string, diff: number, kind: VisionDeficiency | undefined): string {
  const view = kind ? ` under ${kind}` : '';
  return `${a} and ${b} differ by ΔE ${diff.toFixed(1)}${view}, need ${MIN_CATEGORY_DELTA_E}`;
}

function checkSeparation(theme: WayfindTheme, out: ThemeViolation[]): void {
  const views: Array<VisionDeficiency | undefined> = [undefined, 'deuteranopia', 'protanopia'];
  const colors = theme.color.unit.byCategory;
  for (const kind of views) {
    for (const [a, b] of categoryPairs()) {
      const diff = deltaE(simulated(colors[a], kind), simulated(colors[b], kind));
      if (diff < MIN_CATEGORY_DELTA_E) out.push({ criterion: 'C8', message: separationMessage(a, b, diff, kind) });
    }
  }
}

function checkNumbers(theme: WayfindTheme, out: ThemeViolation[]): void {
  const { elevation, light } = theme;
  if (elevation.rimWidth <= 0 || elevation.roofCap <= 0) out.push({ criterion: 'C4', message: 'rimWidth and roofCap must be positive' });
  if (elevation.unitHeight <= elevation.roofCap) out.push({ criterion: 'C1', message: 'unitHeight must exceed roofCap' });
  if (light.roofCompensation < 0) out.push({ criterion: 'C3', message: 'roofCompensation must not be negative' });
}

const CHECKS: readonly Check[] = [checkLabels, checkNonText, checkLightnessBand, checkSeparation, checkNumbers];

/** Token-level checks of the quality bar (C6, C7, C8 and sanity of C3, C4). Empty means the theme passes. */
export function validateTheme(theme: WayfindTheme): ThemeViolation[] {
  const out: ThemeViolation[] = [];
  for (const check of CHECKS) check(theme, out);
  return out;
}
