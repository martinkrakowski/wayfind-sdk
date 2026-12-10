// @vitest-environment node
/// <reference types="node" />
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

describe('markers.css', () => {
  const css = readFileSync(new URL('../markers.css', import.meta.url), 'utf8');

  it('pulses once every 1.8 s, animating only transform and opacity, and stops under reduced motion', () => {
    expect(css).toMatch(/animation:wf-pulse 1\.8s/);
    const keyframes = /@keyframes wf-pulse\{(.*?\})\}/s.exec(css)?.[1] ?? '';
    expect(keyframes).toMatch(/transform/);
    expect(keyframes).toMatch(/opacity/);
    expect(keyframes.replaceAll(/(transform|opacity):[^;}]*/g, '')).not.toMatch(/[a-z-]+:/);
    expect(css).toMatch(/prefers-reduced-motion:reduce\)\{\.wf-here-ring\{animation:none/);
  });

  it('holds no colour of its own: every colour is a theme variable', () => {
    expect(css).not.toMatch(/#[0-9a-f]{3,8}\b/i);
    expect(css).not.toMatch(/\b(rgb|hsl)a?\(/);
  });
});
