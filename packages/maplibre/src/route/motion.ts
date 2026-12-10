export type FrameRequest = (callback: (time: number) => void) => number;

export interface TweenOptions {
  from: number;
  to: number;
  durationMs: number;
  frame: FrameRequest;
  cancelFrame: (handle: number) => void;
  /** Wait at least this long between updates. */
  minIntervalMs?: number;
  onUpdate(value: number): void;
  onDone(): void;
}

export const easeInOutCubic = (t: number): number => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);

/** Run `onUpdate` with eased values from `from` to `to` on animation frames. Returns a cancel function. */
export function tween(options: TweenOptions): () => void {
  const { from, to, durationMs, frame, cancelFrame, minIntervalMs = 0 } = options;
  let handle = 0;
  let start: number | undefined;
  let last = Number.NEGATIVE_INFINITY;
  const step = (time: number): void => {
    start ??= time;
    const t = Math.min(1, (time - start) / durationMs);
    if (t >= 1) {
      options.onUpdate(to);
      options.onDone();
      return;
    }
    if (time - last >= minIntervalMs) {
      last = time;
      options.onUpdate(from + (to - from) * easeInOutCubic(t));
    }
    handle = frame(step);
  };
  handle = frame(step);
  return () => cancelFrame(handle);
}
