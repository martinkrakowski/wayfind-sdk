/** Marker elements. Each is built with DOM calls and `textContent`, never an HTML string. */

function make(className: string, text?: string): HTMLElement {
  const element = document.createElement('div');
  element.className = `wf-marker ${className}`;
  if (text !== undefined) element.textContent = text;
  return element;
}

function child(parent: HTMLElement, className: string): void {
  parent.append(Object.assign(document.createElement('span'), { className }));
}

/** The "you are here" marker: a dot with a pulsing ring. Pass it to `addMarker` with `flat: true`. */
export function hereMarker(): HTMLElement {
  const element = make('wf-here');
  child(element, 'wf-here-ring');
  child(element, 'wf-here-dot');
  return element;
}

/** A numbered step badge. */
export function stepMarker(step: number | string): HTMLElement {
  return make('wf-step', String(step));
}

/** A pin for the destination. */
export function destinationMarker(): HTMLElement {
  const element = make('wf-destination');
  child(element, 'wf-pin');
  return element;
}

/** An entrance chip carrying the entrance's name. */
export function entranceMarker(name: string): HTMLElement {
  return make('wf-entrance', name);
}
