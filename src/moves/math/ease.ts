import { spring, springMemory, type SpringOptions } from "./spring.ts";

/** A curve from progress 0 to 1 onto eased progress, 0 at 0 and 1 at 1; back and elastic overshoot. */
export type Ease = (u: number) => number;

/** Which end of a curve is slow: `in` starts slow, `out` ends slow, `inOut` does both. */
export type EaseDirection = "in" | "out" | "inOut";

const BACK = 1.70158;
const out =
  (curve: Ease): Ease =>
  (u) =>
    1 - curve(1 - u);
const inOut =
  (curve: Ease): Ease =>
  (u) =>
    u < 0.5 ? curve(2 * u) / 2 : 1 - curve(2 - 2 * u) / 2;

const sineIn: Ease = (u) => 1 - Math.cos((u * Math.PI) / 2);
const quadIn: Ease = (u) => u * u;
const cubicIn: Ease = (u) => u * u * u;
const quartIn: Ease = (u) => u ** 4;
const expoIn: Ease = (u) => (u === 0 ? 0 : 2 ** (10 * u - 10));
const bounceOut: Ease = (u) => {
  const n = 7.5625;
  if (u < 1 / 2.75) return n * u * u;
  if (u < 2 / 2.75) return n * (u - 1.5 / 2.75) ** 2 + 0.75;
  if (u < 2.5 / 2.75) return n * (u - 2.25 / 2.75) ** 2 + 0.9375;
  return n * (u - 2.625 / 2.75) ** 2 + 0.984375;
};

/** A back curve that pulls back by `amount` before it goes (`"in"`), overshoots by it as it ends
 * (`"out"`), or both (`"inOut"`); `amount: 0` is the cubic. */
export function backEase(options: {
  readonly amount: number;
  readonly direction: EaseDirection;
}): Ease {
  const { amount, direction } = options;
  if (!(amount >= 0)) throw new RangeError("backEase: amount must be at least 0.");
  const curve: Ease = (u) => u * u * ((amount + 1) * u - amount);
  switch (direction) {
    case "in":
      return curve;
    case "out":
      return out(curve);
    case "inOut":
      return inOut(curve);
  }
}

const SETTLED = 0.001;

/** A spring from 0 settling on 1, fitted to the span; lower `damping` rings more. As `easeTo`'s
 * `ease` it overshoots and settles within `ms`. */
export function springEase(options: SpringOptions): Ease {
  const settle = springMemory(options, SETTLED) / 2;
  if (!Number.isFinite(settle)) throw new RangeError("springEase: damping must be above 0.");
  const left = spring(-1, 0, settle, options).offset;
  return (u) =>
    u <= 0 ? 0 : u >= 1 ? 1 : 1 + spring(-1, 0, u * settle, options).offset - u * left;
}

type Poly = { readonly a: number; readonly b: number; readonly c: number };

/** A CSS `cubic-bezier(x1, y1, x2, y2)` curve from (0, 0) to (1, 1): `x1` and `x2` in [0, 1], `y1` and `y2` may overshoot. */
export function cubicBezier(x1: number, y1: number, x2: number, y2: number): Ease {
  if (![x1, x2].every((x) => x >= 0 && x <= 1))
    throw new RangeError("cubicBezier: x1 and x2 must be in [0, 1].");
  if (!Number.isFinite(y1) || !Number.isFinite(y2))
    throw new RangeError("cubicBezier: y1 and y2 must be finite.");
  const coefficients = (p1: number, p2: number): Poly => {
    const c = 3 * p1;
    const b = 3 * (p2 - p1) - c;
    return { a: 1 - c - b, b, c };
  };
  const X = coefficients(x1, x2);
  const Y = coefficients(y1, y2);
  const sample = (k: Poly, t: number): number => ((k.a * t + k.b) * t + k.c) * t;
  const slope = (t: number): number => (3 * X.a * t + 2 * X.b) * t + X.c;
  const solve = (u: number): number => {
    let t = u;
    for (let i = 0; i < 8; i++) {
      const error = sample(X, t) - u;
      const d = slope(t);
      if (Math.abs(d) < 1e-6) break;
      const next = t - error / d;
      if (!(next >= 0 && next <= 1)) break;
      if (Math.abs(next - t) < 1e-12) return next;
      t = next;
    }
    let lo = 0;
    let hi = 1;
    t = u;
    for (let i = 0; i < 60; i++) {
      const error = sample(X, t) - u;
      if (error < 0) lo = t;
      else hi = t;
      t = (lo + hi) / 2;
    }
    return t;
  };
  return (u) => {
    if (u <= 0) return 0;
    if (u >= 1) return 1;
    return sample(Y, solve(u));
  };
}

const elasticOut: Ease = (u) =>
  u === 0 || u === 1 ? u : 2 ** (-10 * u) * Math.sin((u * 10 - 0.75) * ((2 * Math.PI) / 3)) + 1;

/** `linear`, `sine*`, `quad*`, `cubic*`, `quart*`, `expo*`, `back*` (`In`/`Out`/`InOut`),
 * `elasticOut`, `bounceIn`, `bounceOut`. `In` starts slow, `Out` ends slow, `InOut` does both. */
export const ease = Object.freeze({
  linear: (u: number) => u,
  sineIn,
  sineOut: out(sineIn),
  sineInOut: inOut(sineIn),
  quadIn,
  quadOut: out(quadIn),
  quadInOut: inOut(quadIn),
  cubicIn,
  cubicOut: out(cubicIn),
  cubicInOut: inOut(cubicIn),
  quartIn,
  quartOut: out(quartIn),
  quartInOut: inOut(quartIn),
  expoIn,
  expoOut: out(expoIn),
  expoInOut: inOut(expoIn),
  backIn: backEase({ amount: BACK, direction: "in" }),
  backOut: backEase({ amount: BACK, direction: "out" }),
  backInOut: backEase({ amount: BACK, direction: "inOut" }),
  elasticOut,
  bounceOut,
  bounceIn: out(bounceOut),
} satisfies Readonly<Record<string, Ease>>);
