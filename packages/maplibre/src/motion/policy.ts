export type MotionMode = 'auto' | 'full' | 'reduced';

const QUERY = '(prefers-reduced-motion: reduce)';

type Query = { matches: boolean; addEventListener?: (type: 'change', listener: () => void) => void; removeEventListener?: (type: 'change', listener: () => void) => void };

/** Decides whether motion is reduced. `auto` follows the OS setting and tracks changes to it. */
export class MotionPolicy {
  private mode: MotionMode;
  private readonly query: Query | undefined;
  private readonly listeners = new Set<(reduced: boolean) => void>();

  constructor(mode: MotionMode = 'auto', matchMedia: ((query: string) => Query) | undefined = globalThis.matchMedia?.bind(globalThis)) {
    this.mode = mode;
    this.query = matchMedia?.(QUERY);
    this.query?.addEventListener?.('change', this.onChange);
  }

  get reduced(): boolean {
    if (this.mode === 'auto') return this.query?.matches === true;
    return this.mode === 'reduced';
  }

  setMode(mode: MotionMode): void {
    const before = this.reduced;
    this.mode = mode;
    if (before !== this.reduced) this.notify();
  }

  /** Call `listener` when the effective setting changes. Returns the unsubscribe function. */
  subscribe(listener: (reduced: boolean) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /** `ms` normally, `reducedMs` (default 0: no animation) when motion is reduced. */
  duration(ms: number, reducedMs = 0): number {
    return this.reduced ? Math.min(ms, reducedMs) : ms;
  }

  dispose(): void {
    this.query?.removeEventListener?.('change', this.onChange);
    this.listeners.clear();
  }

  private readonly onChange = (): void => {
    if (this.mode === 'auto') this.notify();
  };

  private notify(): void {
    for (const listener of Array.from(this.listeners)) listener(this.reduced);
  }
}
