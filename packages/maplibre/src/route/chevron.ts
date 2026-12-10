import type { WayfindTheme } from '../theme/types.js';

export const CHEVRON_IMAGE_ID = 'wf-route-chevron';
/** The pattern is drawn at its own size, so the layer that uses it is this wide (CSS px). */
export const CHEVRON_BOX_PX = 8;
export const CHEVRON_PIXEL_RATIO = 2;

export interface ChevronImage {
  width: number;
  height: number;
  data: Uint8ClampedArray;
}

/**
 * Draw one repeat of the direction pattern: a chevron pointing along the line, centred in a tile as long as the
 * theme's spacing. Null where there is no canvas to draw on.
 */
export function drawChevron(theme: WayfindTheme, doc: Document | undefined = globalThis.document): ChevronImage | null {
  const canvas = doc?.createElement('canvas');
  if (!canvas) return null;
  const ratio = CHEVRON_PIXEL_RATIO;
  canvas.width = Math.round(theme.route.chevronSpacingPx * ratio);
  canvas.height = CHEVRON_BOX_PX * ratio;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) return null;
  const cx = canvas.width / 2;
  const cy = canvas.height / 2;
  const arm = CHEVRON_BOX_PX * 0.3 * ratio;
  context.strokeStyle = theme.color.route.chevron;
  context.lineWidth = 1.5 * ratio;
  context.lineCap = 'round';
  context.lineJoin = 'round';
  context.beginPath();
  context.moveTo(cx - arm * 0.6, cy - arm);
  context.lineTo(cx + arm * 0.6, cy);
  context.lineTo(cx - arm * 0.6, cy + arm);
  context.stroke();
  const { width, height, data } = context.getImageData(0, 0, canvas.width, canvas.height);
  return { width, height, data };
}
