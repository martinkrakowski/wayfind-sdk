import type { Padding } from './fit.js';

/** The map corners that host controls, and the padding sides that move them. */
const CORNERS: ReadonlyArray<readonly [selector: string, vertical: 'top' | 'bottom', horizontal: 'left' | 'right']> = [
  ['.maplibregl-ctrl-top-left', 'top', 'left'],
  ['.maplibregl-ctrl-top-right', 'top', 'right'],
  ['.maplibregl-ctrl-bottom-left', 'bottom', 'left'],
  ['.maplibregl-ctrl-bottom-right', 'bottom', 'right'],
];

/** Inset the map's control corners (attribution, zoom buttons) so they stay clear of what covers the map. */
export function applyControlInsets(container: HTMLElement, padding: Padding): void {
  for (const [selector, vertical, horizontal] of CORNERS) {
    const corner = container.querySelector<HTMLElement>(selector);
    if (!corner) continue;
    corner.style[vertical] = `${padding[vertical]}px`;
    corner.style[horizontal] = `${padding[horizontal]}px`;
  }
}
