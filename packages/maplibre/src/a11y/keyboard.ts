/** What the extra map keys do. MapLibre itself handles arrows (pan), plus and minus (zoom) and Shift with arrows (rotate and pitch). */
export interface KeyboardActions {
  /** Move one floor up (1) or down (-1). */
  stepLevel(delta: 1 | -1): void;
  clearSelection(): void;
  /** Select the unit that has keyboard focus. Returns false when none has. */
  activateFocused(): boolean;
}

type Handler = (actions: KeyboardActions) => boolean;

function run(action: () => void): boolean {
  action();
  return true;
}

/** Keys the SDK adds. A handler returns true when it used the key, so the browser's own action is skipped. */
const KEYS: Readonly<Record<string, Handler>> = {
  PageUp: (actions) => run(() => actions.stepLevel(1)),
  PageDown: (actions) => run(() => actions.stepLevel(-1)),
  Escape: (actions) => run(() => actions.clearSelection()),
  Enter: (actions) => actions.activateFocused(),
  ' ': (actions) => actions.activateFocused(),
};

const INTERACTIVE = 'button, [role="button"], a[href], input, select, textarea';

/** True when the key press landed on something that handles Enter and Space itself, such as a marker or a list button. */
function isInteractive(target: EventTarget | null): boolean {
  return target instanceof Element && target.closest(INTERACTIVE) !== null;
}

/** Listen for the extra keys on `container`: the map's root, so keys work from the canvas and from controls inside it. Returns the function that stops listening. */
export function attachKeyboard(container: HTMLElement, actions: KeyboardActions): () => void {
  const onKey = (event: KeyboardEvent): void => {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    if (isInteractive(event.target) && (event.key === 'Enter' || event.key === ' ')) return;
    if (KEYS[event.key]?.(actions)) event.preventDefault();
  };
  container.addEventListener('keydown', onKey);
  return () => container.removeEventListener('keydown', onKey);
}
