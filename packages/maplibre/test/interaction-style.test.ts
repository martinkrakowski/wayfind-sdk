import { describe, expect, it } from 'vitest';
import { cartographyPaint, CARTOGRAPHY_LAYER_IDS } from '../src/style/cartography.js';
import { darkTheme, highContrastTheme, lightTheme, validateTheme } from '../src/theme/index.js';

const text = (value: unknown): string => JSON.stringify(value);

describe('interaction: style', () => {
  const paint = cartographyPaint(lightTheme);

  it('hover colours the roof and not the wall', () => {
    expect(text(paint.roof['fill-extrusion-color'])).toContain('"hover"');
    expect(text(paint.flat['fill-color'])).toContain('"hover"');
    expect(text(paint.wall['fill-extrusion-color'])).not.toContain('"hover"');
  });

  it('a disabled unit takes the disabled colour on roof and wall', () => {
    expect(text(paint.roof['fill-extrusion-color'])).toContain('"disabled"');
    expect(text(paint.wall['fill-extrusion-color'])).toContain('"disabled"');
  });

  it('a selected unit lifts: wall top, roof base and roof top all read the lift feature state', () => {
    for (const [layer, property] of [['wall', 'fill-extrusion-height'], ['roof', 'fill-extrusion-base'], ['roof', 'fill-extrusion-height'], ['roofLod', 'fill-extrusion-base']] as const) {
      expect(text(paint[layer][property])).toContain('"lift"');
    }
  });

  it('the focus ring layer stands above the roofs in the focus ring colour', () => {
    expect(paint.focus['fill-extrusion-color']).toBe(lightTheme.color.unit.focusRing);
    expect(CARTOGRAPHY_LAYER_IDS.focus).toBe('wf-unit-focus');
  });

  it('every built-in theme keeps the focus ring and the selected state at 3:1 against floor and roofs', () => {
    for (const theme of [lightTheme, darkTheme, highContrastTheme]) {
      const violations = validateTheme(theme).filter((v) => /focus ring|selected state/.test(v.message));
      expect(violations).toEqual([]);
    }
  });
});
