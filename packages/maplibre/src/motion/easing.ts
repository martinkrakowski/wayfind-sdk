const NEWTON_STEPS = 8;
const EPSILON = 1e-6;

/** A CSS-style cubic bezier easing function: maps time 0..1 to progress 0..1. */
export function cubicBezier(x1: number, y1: number, x2: number, y2: number): (t: number) => number {
  const axis = (p1: number, p2: number) => {
    const c = 3 * p1;
    const b = 3 * (p2 - p1) - c;
    const a = 1 - c - b;
    return { at: (t: number) => ((a * t + b) * t + c) * t, slope: (t: number) => (3 * a * t + 2 * b) * t + c };
  };
  const x = axis(x1, x2);
  const y = axis(y1, y2);

  const solve = (target: number): number => {
    let t = target;
    for (let i = 0; i < NEWTON_STEPS; i++) {
      const error = x.at(t) - target;
      if (Math.abs(error) < EPSILON) return t;
      const slope = x.slope(t);
      if (Math.abs(slope) < EPSILON) break;
      t -= error / slope;
    }
    let lo = 0;
    let hi = 1;
    t = target;
    while (hi - lo > EPSILON) {
      if (x.at(t) < target) lo = t;
      else hi = t;
      t = (lo + hi) / 2;
    }
    return t;
  };

  return (time) => {
    if (time <= 0) return 0;
    if (time >= 1) return 1;
    return y.at(solve(time));
  };
}

const SLOPE_SAMPLES = 64;

/** The steepest part of an easing curve: how many times faster than the average the value moves at its fastest. */
export function peakSlope(ease: (t: number) => number): number {
  let peak = 1;
  for (let i = 1; i <= SLOPE_SAMPLES; i++) peak = Math.max(peak, (ease(i / SLOPE_SAMPLES) - ease((i - 1) / SLOPE_SAMPLES)) * SLOPE_SAMPLES);
  return peak;
}
