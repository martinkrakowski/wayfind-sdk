/** Colour maths with no dependencies: sRGB, WCAG contrast, CIELAB, colour-vision simulation. */
export type Rgb = readonly [r: number, g: number, b: number];
export type Lab = readonly [l: number, a: number, b: number];

const HEX = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i;

/** Parse `#rgb` or `#rrggbb` into 0..255 channels. Throws on anything else. */
export function parseColor(input: string): Rgb {
  const match = HEX.exec(input.trim());
  const digits = match?.[1];
  if (digits === undefined) throw new Error(`Unsupported colour "${input}": use #rgb or #rrggbb`);
  const full = digits.length === 3 ? [...digits].map((c) => c + c).join('') : digits;
  const value = Number.parseInt(full, 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}

const clamp255 = (n: number): number => Math.min(255, Math.max(0, Math.round(n)));
const hex2 = (n: number): string => clamp255(n).toString(16).padStart(2, '0');

export function toHex(rgb: Rgb): string {
  return `#${hex2(rgb[0])}${hex2(rgb[1])}${hex2(rgb[2])}`;
}

const toLinear = (c: number): number => {
  const s = c / 255;
  return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
};
const fromLinear = (v: number): number => {
  const c = Math.min(1, Math.max(0, v));
  return 255 * (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055);
};

/** WCAG relative luminance, 0..1. */
export function luminance(rgb: Rgb): number {
  return 0.2126 * toLinear(rgb[0]) + 0.7152 * toLinear(rgb[1]) + 0.0722 * toLinear(rgb[2]);
}

/** WCAG contrast ratio, 1..21, symmetric. */
export function contrast(a: Rgb | string, b: Rgb | string): number {
  const la = luminance(typeof a === 'string' ? parseColor(a) : a);
  const lb = luminance(typeof b === 'string' ? parseColor(b) : b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

const WHITE = [0.95047, 1, 1.08883] as const;
const labF = (t: number): number => (t > 216 / 24389 ? Math.cbrt(t) : (24389 / 27 * t + 16) / 116);

/** sRGB (D65) to CIELAB. */
export function toLab(rgb: Rgb): Lab {
  const r = toLinear(rgb[0]);
  const g = toLinear(rgb[1]);
  const b = toLinear(rgb[2]);
  const x = labF((0.4124564 * r + 0.3575761 * g + 0.1804375 * b) / WHITE[0]);
  const y = labF(0.2126729 * r + 0.7151522 * g + 0.072175 * b);
  const z = labF((0.0193339 * r + 0.119192 * g + 0.9503041 * b) / WHITE[2]);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}

/** CIE76 colour difference. Stricter than CIEDE2000 for saturated colours, which suits a gate. */
export function deltaE(a: Rgb | string, b: Rgb | string): number {
  const la = toLab(typeof a === 'string' ? parseColor(a) : a);
  const lb = toLab(typeof b === 'string' ? parseColor(b) : b);
  return Math.hypot(la[0] - lb[0], la[1] - lb[1], la[2] - lb[2]);
}

/** Linear mix: 0 gives `a`, 1 gives `b`. Works on 0..255 channels, returns a hex string. */
export function mix(a: string, b: string, t: number): string {
  const ca = parseColor(a);
  const cb = parseColor(b);
  return toHex([ca[0] + (cb[0] - ca[0]) * t, ca[1] + (cb[1] - ca[1]) * t, ca[2] + (cb[2] - ca[2]) * t]);
}

/** Multiply each channel by `1 - amount`. */
export function darken(color: string, amount: number): string {
  const c = parseColor(color);
  const k = 1 - amount;
  return toHex([c[0] * k, c[1] * k, c[2] * k]);
}

/** Subtract `levels` (0..255 units) from every channel, clamped at 0. */
export function subtract(color: string, levels: number): string {
  const c = parseColor(color);
  return toHex([c[0] - levels, c[1] - levels, c[2] - levels]);
}

export type VisionDeficiency = 'deuteranopia' | 'protanopia';

// Machado et al. 2009, severity 1.0, applied to linear RGB.
const CVD_MATRIX: Record<VisionDeficiency, readonly number[]> = {
  deuteranopia: [0.367322, 0.860646, -0.227968, 0.280085, 0.672501, 0.047413, -0.01182, 0.04294, 0.968881],
  protanopia: [0.152286, 1.052583, -0.204868, 0.114503, 0.786281, 0.099216, -0.003882, -0.048116, 1.051998],
};

/** Simulate how a colour looks with a red-green colour-vision deficiency. */
export function simulateDeficiency(rgb: Rgb, kind: VisionDeficiency): Rgb {
  const m = CVD_MATRIX[kind];
  const [r, g, b] = [toLinear(rgb[0]), toLinear(rgb[1]), toLinear(rgb[2])];
  const row = (i: number): number => fromLinear((m[i] ?? 0) * r + (m[i + 1] ?? 0) * g + (m[i + 2] ?? 0) * b);
  return [row(0), row(3), row(6)];
}
