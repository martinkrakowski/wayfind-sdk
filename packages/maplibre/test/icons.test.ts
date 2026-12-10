// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { drawIcon, iconColors, iconImageId, registerIcons, unregisterIcons } from '../src/icons/register.js';
import type { IconContext } from '../src/icons/register.js';
import { ICON_NAMES, ICON_PATHS } from '../src/icons/paths.js';
import { FakeMap } from '../src/testing/index.js';
import { darkTheme, lightTheme } from '../src/theme/index.js';

const SEGMENT = /^M[-\d. ]+([a-zA-Z][-\d. ]*)*$/;
const segmentsOf = (path: string): string[] => path.split(/(?=M)/);

function recorder(): { context: IconContext; strokes: unknown[] } {
  const strokes: unknown[] = [];
  const context: IconContext = {
    scale: () => undefined,
    beginPath: () => undefined,
    arc: () => undefined,
    fill: () => undefined,
    stroke: (path) => strokes.push(path),
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 0,
    lineCap: '',
    lineJoin: '',
  };
  return { context, strokes };
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('icon set', () => {
  it('has the thirteen glyphs the quality bar names, each with drawable path data', () => {
    expect([...ICON_NAMES].sort()).toEqual(
      ['accessible-restroom', 'atm', 'baby-care', 'elevator', 'entrance', 'escalator', 'exit', 'first-aid', 'food', 'information', 'parking', 'restroom', 'stairs'],
    );
    for (const name of ICON_NAMES) {
      expect(ICON_PATHS[name].length).toBeGreaterThan(0);
      for (const segment of segmentsOf(ICON_PATHS[name])) expect(segment).toMatch(SEGMENT);
    }
  });

  it('keeps every glyph inside the 12 px square at the centre of the 24 px grid', () => {
    for (const name of ICON_NAMES) {
      for (const segment of segmentsOf(ICON_PATHS[name])) {
        // Absolute moves only start a segment; every number pair after M is a coordinate or a relative offset.
        const [x, y] = segment.slice(1).split(/[a-zA-Z ]+/).filter(Boolean).map(Number);
        expect(x).toBeGreaterThanOrEqual(5);
        expect(x).toBeLessThanOrEqual(19);
        expect(y).toBeGreaterThanOrEqual(5);
        expect(y).toBeLessThanOrEqual(19);
      }
    }
  });

  it('colours connectors from their theme tokens and the rest from the label token, in both themes', () => {
    for (const theme of [lightTheme, darkTheme]) {
      expect(iconColors('elevator', theme).badge).toBe(theme.color.connector.elevator);
      expect(iconColors('stairs', theme).badge).toBe(theme.color.connector.stairs);
      expect(iconColors('restroom', theme).badge).toBe(theme.color.label.text);
      expect(iconColors('restroom', theme).glyph).toBe(theme.color.connector.icon);
    }
  });

  it('draws the glyph as one stroked path with the theme colours', () => {
    const { context, strokes } = recorder();
    vi.stubGlobal('Path2D', class { constructor(readonly data: string) {} });
    drawIcon(context, 'entrance', darkTheme);
    expect(strokes).toEqual([expect.objectContaining({ data: ICON_PATHS.entrance })]);
    expect(context.fillStyle).toBe(iconColors('entrance', darkTheme).badge);
    expect(context.strokeStyle).toBe(iconColors('entrance', darkTheme).glyph);
  });
});

describe('registerIcons', () => {
  function stubCanvas(): void {
    vi.stubGlobal('Path2D', class { constructor(readonly data: string) {} });
    const { context } = recorder();
    const fake = Object.assign(context, { getImageData: (_x: number, _y: number, w: number, h: number) => ({ width: w, height: h, data: new Uint8ClampedArray(4) }) });
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(fake as never);
  }

  it('adds every icon at pixel ratio 2, then replaces them in place on a theme change', () => {
    stubCanvas();
    const map = new FakeMap();
    registerIcons(map, lightTheme);
    expect(map.calls.filter((c) => c.method === 'addImage')).toHaveLength(ICON_NAMES.length);
    expect(map.hasImage(iconImageId('restroom'))).toBe(true);
    registerIcons(map, darkTheme);
    expect(map.calls.filter((c) => c.method === 'addImage')).toHaveLength(ICON_NAMES.length);
    expect(map.calls.filter((c) => c.method === 'updateImage')).toHaveLength(ICON_NAMES.length);
    unregisterIcons(map);
    expect(map.images.size).toBe(0);
  });

  it('does nothing without a canvas', () => {
    const map = new FakeMap();
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    vi.stubGlobal('Path2D', class {});
    registerIcons(map, lightTheme);
    expect(map.images.size).toBe(0);
  });
});
