import type { WayfindTheme } from '../theme/types.js';

/** The CSS variables `markers.css` reads, taken from a theme. */
export function markerVariables(theme: WayfindTheme): Record<string, string> {
  const { marker } = theme.color;
  return {
    '--wf-here': marker.here,
    '--wf-here-ring': marker.hereRing,
    '--wf-step': marker.step,
    '--wf-step-text': marker.stepText,
    '--wf-destination': marker.destination,
    '--wf-entrance': marker.entrance,
    '--wf-focus-ring': theme.color.unit.focusRing,
    '--wf-font': theme.type.fontStack.join(', '),
  };
}

export function applyMarkerVariables(element: HTMLElement, theme: WayfindTheme): void {
  for (const [name, value] of Object.entries(markerVariables(theme))) element.style.setProperty(name, value);
}
