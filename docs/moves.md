# gerak/moves

Every export of `gerak/moves`, generated from its source. [engine.md](engine.md) explains how moves run;
each move here is `(t, start, params) => pose | null`, passed to `element.run(move, params)`.

## Moves

### `springTo`

Springs each property of `to` there, from where it is and as fast as it is moving.

`springTo(t, start, params)`, with params:

- `to: Pose` — Where each named property goes.
- `stiffness?: number` — Pull towards the target per second squared, per unit away; above 0. Default 170.
- `damping?: number` — Drag on the speed per second; above 0. Default 26.

A unit-mass spring. It rings when damping is below `2 * sqrt(stiffness)`; the defaults, 170 and
26, sit just under that: no visible ring, settled to the eye in about half a second.

### `easeTo`

Eases each property of `to` there over `ms`, from where it is; it sets its own speed.

`easeTo(t, start, params)`, with params:

- `to: Pose` — Where each named property goes.
- `ms: number` — How long it takes, in ms; above 0.
- `ease?: Ease` — A curve from `ease`, `backEase` or `springEase`, or any (u) => number; default `ease.cubicInOut`.

### `arc`

Travels to `to` over `ms` along a path lifted by `height`, leaving at the speed it had and arriving
at rest. It always moves `y`, so it takes `y` over even when `to` has none.

`arc(t, start, params)`, with params:

- `to: Pose` — Where each named property goes; a `y` left out stays where it is, but the path still lifts.
- `ms: number` — How long it takes, in ms; above 0.
- `height: number` — How far the path lifts above the straight line at its middle, in px; up is negative `y`.

### `kick`

Adds `speed` to each named property's speed and springs it back to where it began: a knock
that rings and settles, for an `add` lane or on top of a pose at rest.

`kick(t, start, params)`, with params:

- `speed: Pose` — Units per second added to each property's speed; the spring brings it back to where it began.
- `stiffness?: number` — Pull towards the target per second squared, per unit away; above 0. Default 170.
- `damping?: number` — Drag on the speed per second; above 0. Default 26.

A unit-mass spring. It rings when damping is below `2 * sqrt(stiffness)`; the defaults, 170 and
26, sit just under that: no visible ring, settled to the eye in about half a second.

### `throwOut`

Flies off from where it is with its own speed plus `vx`, `vy`, falling under gravity, turning by
`spin` and fading out, over `ms`: an exit for `remove`.

`throwOut(t, start, params)`, with params:

- `vx: number` — Speed added to the element's own in x, in px per second.
- `vy: number` — Speed added to the element's own in y, in px per second; up is negative.
- `ms: number` — How long the throw lasts, in ms; above 0.
- `gravity?: number` — Pull down in px per second squared; default 1200.
- `spin?: number` — Turn in degrees per second, added to the element's own; default none.
- `fade?: boolean` — Whether opacity falls to 0 over the throw; default true.

## Curves

### `ease`

`linear`, `sine*`, `quad*`, `cubic*`, `quart*`, `expo*`, `back*` (`In`/`Out`/`InOut`),
`elasticOut`, `bounceIn`, `bounceOut`. `In` starts slow, `Out` ends slow, `InOut` does both.

Curves: `linear`, `sineIn`, `sineOut`, `sineInOut`, `quadIn`, `quadOut`, `quadInOut`, `cubicIn`, `cubicOut`, `cubicInOut`, `quartIn`, `quartOut`, `quartInOut`, `expoIn`, `expoOut`, `expoInOut`, `backIn`, `backOut`, `backInOut`, `elasticOut`, `bounceOut`, `bounceIn`.

### `backEase`

A back curve that pulls back by `amount` before it goes (`"in"`), overshoots by it as it ends
(`"out"`), or both (`"inOut"`); `amount: 0` is the cubic.

```ts
backEase: (options: { readonly amount: number; readonly direction: EaseDirection; }) => Ease
```

### `springEase`

A spring from 0 settling on 1, fitted to the span; lower `damping` rings more. As `easeTo`'s
`ease` it overshoots and settles within `ms`.

```ts
springEase: (options: SpringOptions) => Ease
```

## Math

### `spring`

Where a spring is, `seconds` after it left `offset` from its goal at `speed`, and how fast it goes.

```ts
spring: (offset: number, speed: number, seconds: number, options: SpringOptions) => SpringState
```

### `springMemory`

Seconds until what a spring was doing shrinks below `rest` of its size, at half its decay rate to cover ringing.

```ts
springMemory: (options: SpringOptions, rest: number) => number
```

### `mix`

The number `share` of the way from `from` to `to`.

```ts
mix: (from: number, to: number, share: number) => number
```

### `clamp`

`value` in `[min, max]`; `NaN` propagates.

```ts
clamp: (value: number, min: number, max: number) => number
```

### `seeded`

Repeatable random numbers from 0 up to 1 for a seed, so a scattered scene is the same each run; use
it, never `Math.random()`.

```ts
seeded: (seed: number) => () => number
```

## Types

### `Ease`

A curve from progress 0 to 1 onto eased progress, 0 at 0 and 1 at 1; back and elastic overshoot.

```ts
type Ease = (u: number) => number
```

### `SpringOptions`

A unit-mass spring: pull towards its goal per second squared, and drag on its speed per second.

```ts
type SpringOptions = { stiffness: number; damping: number }
```

### `SpringState`

Where a spring is from its goal, and how fast it moves, in units and units a second.

```ts
type SpringState = { offset: number; speed: number }
```
