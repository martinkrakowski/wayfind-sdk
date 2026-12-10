import type { MotionPolicy } from './policy.js';

export interface AnimateOptions {
  durationMs: number;
  easing: (t: number) => number;
  /** Called with raw and eased progress, 0..1. The last call is always (1, 1). */
  onFrame: (progress: number, eased: number) => void;
  policy?: MotionPolicy;
  /** Duration when motion is reduced. Default 0: a single frame. */
  reducedMs?: number;
  /** Frame scheduler; default `requestAnimationFrame`. */
  requestFrame?: (callback: (now: number) => void) => unknown;
}

export interface Animation {
  /** Resolves true when it ran to the end, false when cancelled. */
  finished: Promise<boolean>;
  cancel(): void;
}

function defaultFrame(callback: (now: number) => void): unknown {
  if (typeof requestAnimationFrame === 'function') return requestAnimationFrame(callback);
  return setTimeout(() => callback(Date.now()), 16);
}

/** The one frame loop. It checks the motion policy, so no caller has to. */
export function animate(options: AnimateOptions): Animation {
  const { easing, onFrame } = options;
  const schedule = options.requestFrame ?? defaultFrame;
  const duration = options.policy ? options.policy.duration(options.durationMs, options.reducedMs) : options.durationMs;
  let cancelled = false;
  let settle: (completed: boolean) => void = () => undefined;
  const finished = new Promise<boolean>((resolve) => {
    settle = resolve;
  });

  if (duration <= 0) {
    onFrame(1, 1);
    settle(true);
    return { finished, cancel: () => undefined };
  }

  let start: number | undefined;
  const tick = (now: number): void => {
    if (cancelled) return;
    start ??= now;
    const progress = Math.min(1, (now - start) / duration);
    onFrame(progress, progress >= 1 ? 1 : easing(progress));
    if (progress >= 1) settle(true);
    else schedule(tick);
  };
  schedule(tick);
  return {
    finished,
    cancel: () => {
      if (cancelled) return;
      cancelled = true;
      settle(false);
    },
  };
}
