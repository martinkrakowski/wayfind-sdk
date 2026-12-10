import type { MapLike } from '../types.js';
import type { WayfindTheme } from '../theme/types.js';
import { ICON_NAMES, ICON_PATHS } from './paths.js';
import type { IconName } from './paths.js';

/** Grid size in CSS px; images are drawn at twice this and registered with a pixel ratio of 2. */
const GRID = 24;
const SCALE = 2;
const STROKE = 1.8;

/** The id every amenity image is registered under. */
export const ICON_PREFIX = 'wf-icon-';
export const iconImageId = (name: IconName): string => ICON_PREFIX + name;

/** The 2D context calls the icon drawing uses, so a test can pass a recording stand-in. */
export interface IconContext {
  scale(x: number, y: number): void;
  beginPath(): void;
  arc(x: number, y: number, radius: number, start: number, end: number): void;
  fill(): void;
  stroke(path: Path2D): void;
  fillStyle: string;
  strokeStyle: string;
  lineWidth: number;
  lineCap: string;
  lineJoin: string;
}

/** Badge and glyph colours of one icon in one theme. */
export function iconColors(name: IconName, theme: WayfindTheme): { badge: string; glyph: string } {
  const { connector, marker, label } = theme.color;
  const badges: Partial<Record<IconName, string>> = { ...connector, entrance: marker.entrance, exit: marker.destination, 'first-aid': marker.destination };
  return { badge: badges[name] ?? label.text, glyph: connector.icon };
}

/** Draw one icon, a filled round badge with the glyph in it, onto a context that is already `GRID` px wide. */
export function drawIcon(context: IconContext, name: IconName, theme: WayfindTheme): void {
  const { badge, glyph } = iconColors(name, theme);
  context.beginPath();
  context.arc(GRID / 2, GRID / 2, GRID / 2 - 0.5, 0, Math.PI * 2);
  context.fillStyle = badge;
  context.fill();
  context.strokeStyle = glyph;
  context.lineWidth = STROKE;
  context.lineCap = 'round';
  context.lineJoin = 'round';
  context.stroke(new Path2D(ICON_PATHS[name]));
}

function render(name: IconName, theme: WayfindTheme): ImageData | undefined {
  if (typeof document === 'undefined' || typeof Path2D === 'undefined') return undefined;
  const canvas = document.createElement('canvas');
  canvas.width = GRID * SCALE;
  canvas.height = GRID * SCALE;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) return undefined;
  context.scale(SCALE, SCALE);
  drawIcon(context as unknown as IconContext, name, theme);
  return context.getImageData(0, 0, canvas.width, canvas.height);
}

/**
 * Draw every amenity icon in the theme's colours and register it with the map; call again after a theme
 * change and the images are replaced in place. Does nothing where there is no canvas (a server, a test double).
 */
export function registerIcons(map: MapLike, theme: WayfindTheme): void {
  for (const name of ICON_NAMES) {
    const image = render(name, theme);
    if (!image) return;
    const id = iconImageId(name);
    if (map.hasImage(id)) map.updateImage(id, image);
    else map.addImage(id, image, { pixelRatio: SCALE });
  }
}

/** Remove the images `registerIcons` added. */
export function unregisterIcons(map: MapLike): void {
  for (const name of ICON_NAMES) if (map.hasImage(iconImageId(name))) map.removeImage(iconImageId(name));
}
