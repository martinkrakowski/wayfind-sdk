import { describe, expect, it, vi } from 'vitest';
import { animate, cubicBezier, defaultMotionTokens, MotionPolicy, peakSlope, resolveMotionTokens } from '../src/motion/index.js';

describe('cubicBezier', () => {
  it.each([['standard'], ['emphasized']] as const)('%s starts at 0, ends at 1 and never goes backwards', (name) => {
    const ease = cubicBezier(...defaultMotionTokens.easing[name]);
    expect(ease(0)).toBe(0);
    expect(ease(1)).toBe(1);
    let previous = 0;
    for (let i = 1; i <= 100; i++) {
      const value = ease(i / 100);
      expect(value).toBeGreaterThanOrEqual(previous);
      previous = value;
    }
  });

  it('matches the identity for a linear curve and eases in the middle of a standard one', () => {
    expect(cubicBezier(0, 0, 1, 1)(0.3)).toBeCloseTo(0.3, 4);
    expect(cubicBezier(0.4, 0, 0.2, 1)(0.5)).toBeGreaterThan(0.5);
  });
});

describe('peakSlope', () => {
  it('is 1 for a linear curve and above 1 for an ease', () => {
    expect(peakSlope((t) => t)).toBeCloseTo(1, 6);
    expect(peakSlope(cubicBezier(...defaultMotionTokens.easing.standard))).toBeGreaterThan(1.3);
  });
});

describe('motion tokens', () => {
  it('merges overrides without touching the defaults', () => {
    const tokens = resolveMotionTokens({ duration: { focus: 500 }, camera: { step: { pitch: 30 } } });
    expect(tokens.duration.focus).toBe(500);
    expect(tokens.duration.step).toBe(defaultMotionTokens.duration.step);
    expect(tokens.camera.step).toEqual({ pitch: 30, maxZoom: 20.5 });
    expect(defaultMotionTokens.duration.focus).toBe(900);
  });
});

function media(initial: boolean) {
  const listeners = new Set<() => void>();
  const query = {
    matches: initial,
    addEventListener: (_type: 'change', listener: () => void) => listeners.add(listener),
    removeEventListener: (_type: 'change', listener: () => void) => listeners.delete(listener),
  };
  return { query, listeners, change: (next: boolean) => { query.matches = next; for (const l of Array.from(listeners)) l(); } };
}

describe('MotionPolicy', () => {
  it('follows the media query in auto mode and notifies on a change', () => {
    const m = media(false);
    const policy = new MotionPolicy('auto', () => m.query);
    const seen: boolean[] = [];
    policy.subscribe((reduced) => seen.push(reduced));
    expect(policy.reduced).toBe(false);
    m.change(true);
    expect(policy.reduced).toBe(true);
    expect(seen).toEqual([true]);
    policy.dispose();
    expect(m.listeners.size).toBe(0);
  });

  it('lets an explicit mode override the OS setting', () => {
    const policy = new MotionPolicy('full', () => media(true).query);
    expect(policy.reduced).toBe(false);
    policy.setMode('reduced');
    expect(policy.reduced).toBe(true);
    expect(policy.duration(350, 150)).toBe(150);
    expect(policy.duration(100, 150)).toBe(100);
    expect(policy.duration(350)).toBe(0);
  });

  it('is not reduced when there is no matchMedia', () => {
    expect(new MotionPolicy('auto', undefined).reduced).toBe(false);
  });
});

function manualFrames() {
  const queue: Array<(now: number) => void> = [];
  return { requestFrame: (cb: (now: number) => void) => queue.push(cb), run: (now: number) => queue.shift()?.(now), size: () => queue.length };
}

describe('animate', () => {
  it('runs to the end on eased progress', async () => {
    const frames = manualFrames();
    const onFrame = vi.fn();
    const run = animate({ durationMs: 100, easing: (t) => t * t, onFrame, requestFrame: frames.requestFrame });
    frames.run(1000);
    frames.run(1050);
    frames.run(1100);
    expect(await run.finished).toBe(true);
    expect(onFrame.mock.calls).toEqual([[0, 0], [0.5, 0.25], [1, 1]]);
  });

  it('draws one final frame at once under reduced motion', async () => {
    const onFrame = vi.fn();
    const policy = new MotionPolicy('reduced', undefined);
    expect(await animate({ durationMs: 400, easing: (t) => t, onFrame, policy }).finished).toBe(true);
    expect(onFrame).toHaveBeenCalledExactlyOnceWith(1, 1);
  });

  it('keeps a short fade under reduced motion when asked to', () => {
    const frames = manualFrames();
    const policy = new MotionPolicy('reduced', undefined);
    animate({ durationMs: 350, reducedMs: 150, easing: (t) => t, onFrame: () => undefined, policy, requestFrame: frames.requestFrame });
    expect(frames.size()).toBe(1);
  });

  it('stops scheduling after cancel and reports it', async () => {
    const frames = manualFrames();
    const onFrame = vi.fn();
    const run = animate({ durationMs: 100, easing: (t) => t, onFrame, requestFrame: frames.requestFrame });
    frames.run(0);
    run.cancel();
    frames.run(50);
    expect(await run.finished).toBe(false);
    expect(onFrame).toHaveBeenCalledTimes(1);
    expect(frames.size()).toBe(0);
  });
});
