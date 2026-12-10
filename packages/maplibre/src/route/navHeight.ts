import { CARTOGRAPHY_LAYER_IDS, cartographyPaint, liftExpression } from '../style/cartography.js';
import type { WayfindTheme } from '../theme/types.js';
import type { MapLike } from '../types.js';

type HeightKey = 'wall' | 'roofLod' | 'roof';
const KEYS: readonly HeightKey[] = ['wall', 'roofLod', 'roof'];

/**
 * Cap the height of every block at `capM` metres by lowering the blocks that are taller. At or above the theme's
 * unit height the cartography's own expressions are put back. Heights are data-driven, so each call re-lays the
 * layers out: callers step it a few times a second, never per frame.
 */
export function applyUnitHeightCap(map: MapLike, theme: WayfindTheme, capM: number): void {
  const restore = capM >= theme.elevation.unitHeight;
  const original = cartographyPaint(theme);
  const capped: unknown = ['min', ['get', 'height'], capM];
  // A selected unit's lift (feature state) rides on top of the cap.
  const height: unknown = ['+', capped, liftExpression()];
  const top: unknown = ['+', height, theme.elevation.roofCap];
  for (const key of KEYS) {
    const id = CARTOGRAPHY_LAYER_IDS[key];
    if (!map.getLayer(id)) continue;
    const paint = original[key];
    const next = key === 'wall' ? height : top;
    map.setPaintProperty(id, 'fill-extrusion-height', restore ? paint['fill-extrusion-height'] : next);
    if (key !== 'wall') map.setPaintProperty(id, 'fill-extrusion-base', restore ? paint['fill-extrusion-base'] : height);
  }
}
