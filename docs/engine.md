# gerak

gerak moves the elements of a web page or a reel. The app decides when things move; gerak keeps each motion continuous
when it starts, changes or stops, combines motions on one element, and draws the same frames for the same calls. This
page is the complete reference; the agent skills (`npx gerak skills`) say which part of it a task needs.

```js
import { createEngine } from "gerak";
import { composeWriters, createDomWriter, createFrameClock } from "gerak/dom";
import { springTo, easeTo, arc, kick, throwOut, follow, ease, seeded } from "gerak/moves";

const clock = createFrameClock(); // clock.now() is on performance.now()'s time, in ms
const engine = createEngine({ clock, writer: createDomWriter() }); // one per page
```

It is JavaScript with types, for a `<script type="module">` under a dev server that resolves bare imports (Vite).

**Installing from a folder:** build gerak there (`npm run build`), then run `npm install <path to gerak>` in the
project. npm links the folder, so `npx gerak` runs and a module's `gerak/moves` import resolves; a `.js` module needs
`"type": "module"` in the project's `package.json` (or use `.mjs`).

**Without a bundler:** map `"gerak"`, `"gerak/moves"`, `"gerak/dom"` and `"gerak/rig"` to `dist/gerak.browser.js` (exported as `gerak/browser`) in a `<script type="importmap">`.
`dist/gerak.browser.min.js` (`gerak/browser.min`) is the same file made small for a live page. With a bundler, a page
gets only the modules it uses.

- `createEngine({ clock, writer })` from `gerak` creates an engine (one per page) with `element`, `derive`, `deriveAll`,
  `group`, `value`, `smooth`, `watch`, `cross`, `time`, `pausableTime`, `reduceMotion`, `motionReduced`, `draw`,
  `onCall` and `dispose`.
- `engine.dispose()` ends the engine for good, for a page or a part of one that goes away: it asks for no frame and
  writes nothing more, and every call on it does nothing. The nodes stay as they are. Dispose the writer after it
  (`writer.dispose()`), which is yours, and stop what the page itself listens to.
- `createFrameClock()` from `gerak/dom` returns a `Clock` on `performance.now()`'s time that ticks with
  `requestAnimationFrame`. In a tick `now()` is the frame's own time, however late the callback runs, so motion steps
  evenly. Between two frames of a motion it stays at the last frame's time. With no frame asked for, or 100 ms after
  the last one, it runs on by itself. It never goes back.

## Pose

A pose is numbers by name, as an offset from where the page's layout puts the element: `x` and `y` in px, `depth`
in px toward the viewer (`translateZ`), `perspective` in px (written only when finite and above 0), `rotate` in
degrees clockwise, `rotateX` and `rotateY` in degrees (CSS's own `rotateX()` and `rotateY()`), `scale`, `scaleX`,
`scaleY`, `opacity`, `z` as rounded integer `z-index`, and any other name `n`, which the writer puts on the element
as the CSS variable `--n` (`scaleZ` multiplies on `add` lanes like the other scales). The transform is written as
`perspective`, `translate` (or `translate3d` when `depth` is carried), `rotate`, `rotateX`, `rotateY` (in
`EULER_ORDER_3D` order), then `scale`, `scaleX`, `scaleY`, each only when carried. Give a card perspective in its
rest pose (`engine.element(card, { perspective: 800 })`), or set CSS `perspective` on a parent when cards share one
vanishing point; back faces, `transform-style` and `transform-origin` stay the page's CSS.

- `createDomWriter({ custom? })` accepts HTML and SVG elements, sets inline `transform`, `opacity`, `z-index` and `--n`,
  delegates keys in `custom` exclusively (passing `undefined` once when dropped), accepts late registrations through
  `addCustom(writers)`, and clears properties when a pose stops carrying them. Do not set `transform` or `opacity`
  yourself on a moved element and give it no CSS `transition` on them; a layout transform goes on a wrapper.
  `detach(node, { keep: true })` leaves an empty comment node in its place; `dispose()` removes the comments and the
  reader, and nodes still in the page keep their last styles.
- `writer.addCustom(writers)` (on `createDomWriter` and `createThreeWriter`) registers or replaces custom pose key
  writers for subsequent writes, using the same shape as `options.custom`. After `dispose()` it throws
  `"gerak: addCustom after dispose"`. On DOM, a key that previously wrote `--n` clears that CSS variable automatically
  on the next write; on Three.js, replacing a key's writer invokes the new writer on the next write even when the
  value is unchanged.
- `writer.drawing(node, how)` on a `createDomWriter` sets when the browser draws `node` and holds the drawing in memory,
  until it is set again (`Drawing`). `node` may be one the engine writes or any other, such as a section's wrapper:
  - `"auto"` (every node's start): as the browser decides. Chromium lets go at opacity 0, unless the CSS says
    `will-change: opacity`, and keeps what waits just off screen.
  - `"ahead"`: drawn at once, also at opacity 0, and then kept, so its first frame on screen needs no drawing. For 250 ms
    the writer writes 0.001 for an opacity of 0, which changes no pixel; from then on it writes the 0, which costs a frame
    nothing, and `will-change: opacity` has the browser keep the drawing. Rest the node where it will appear: the browser
    draws nothing ahead far off screen. Set it shortly before the node is needed, once its pictures have loaded, and
    `"auto"` or `"none"` when that has passed. To draw changed content again, set `"auto"` and then `"ahead"`.
  - `"near"`: hidden while its own box is more than half a view off screen. For pictures, not for links or text: what is
    hidden leaves the tab order and screen readers. What it holds outside its own box does not count, a node with no box
    is never hidden, and one that jumps in from further away shows a frame late.
  - `"none"`: hidden (`visibility: hidden`), and so is all in it that sets no `visibility` of its own. For what an
    opaque panel covers: gerak cannot know what covers what, so the page says it once the panel is over it. `"none"`
    frees GPU drawing memory only, not network downloads or image decoding: off-screen `<img src>` and CSS
    `background-image` / `mask` URLs still fetch unless held back (for example with `data-src` / `[data-warm]` or lazy
    mounting).

  The writer owns the inline `visibility` of a node it was told about, and its inline `will-change` while it is drawn
  ahead. An app's own browser on a phone can have little
  memory for drawings and leaves out what does not fit; start Chromium with `--force-gpu-mem-available-mb=56` to see that
  on a computer.
- `createWriterRouter()` from `gerak/dom` (re-exported by `gerak/browser`) returns a `WriterRouter`, a dynamic writer
  router for code-split pages keeping one engine. `add(is, writer)` registers routes in order and returns an idempotent
  remove function that stops forwarding to the route without disposing its writer. `write` routes to the first match
  and throws a `TypeError` when no route matches; `cut` and `detach` (forwarding `{ keep }`) do nothing when unmatched.
  `flush()` and `dispose()` call each distinct registered writer once in registration order; `dispose()` is idempotent
  and clears routes. After `dispose()`, `write` throws `"gerak: write after dispose"` and `add` throws
  `"gerak: add after dispose"`.
- `composeWriters(...writers)` combines writers across `write`, `detach` (forwarding `{ keep }`), optional `flush` and
  optional `dispose` (calling each distinct writer's `dispose` once; `routeWriters`, under 3D, picks one writer per
  node instead). Custom `Writer`s may implement `flush()` to run once at the end of dirty ticks after all writes and
  detaches, `detach(node, { keep: true })` to take the node out while keeping its place so a later `write` puts it back
  there, and `dispose()` to free every kept place, remove its reader and forget every node (a write after it throws).
- `cssTransform(pose)` from `gerak/dom` formats a pose as one CSS `transform` string (`perspective`,
  `translate`/`translate3d`, `EULER_ORDER_3D` turns, scales), empty when the pose carries none.
- `identity(name)` from `gerak` returns the neutral value for a pose property: `1` for `scale`, `scaleX`, `scaleY`,
  `scaleZ` and `opacity`, `0` for any other name.

## Elements and runs

```js
const card = engine.element(node, { x: 0, y: 0, opacity: 1 }); // writes this rest pose at once
const run = card.run(springTo, { to: { x: 120 } });           // starts now
run.change({ to: { x: 60 } });                                // starts again from where it is
run.stop();                                                   // freezes where it is
card.remove(throwOut, { vx: 200, vy: -500, ms: 600 });        // exit, then node.remove()
```

- `engine.element(node, rest)` makes the element that writes `node`, and writes `rest` (an offset pose) at once. It
  returns the element: `run`, `lane`, `release`, `pose`, `runs`, `cut`, `stop` and `remove`.
- An element at rest costs a frame nothing: the engine leaves it out until a call, a value or an element it reads touches
  it. A page can hold thousands; what counts is how many move at once.
- Every run starts from where the element is and how fast it moves. Starting a new run on a property mid-motion is
  how to re-aim it; three clicks 80 ms apart that each start a `springTo` give one continuous path.
- A run takes over only the properties it returns, for good: a cookie still dropping in `y` keeps dropping while a
  new spring moves its `x`, and once a newer run has taken `x`, older runs never show it again.
- `change(params)` starts the same run again from its pose and speed; a property its new move no longer returns
  stays where it was. Give it a new params object: the moves work out what a params object gives once, so one
  changed in place keeps its old meaning.
- `run.stop()` freezes the run where it is; a run that has not reached its `at` is cancelled.
- `element.stop({ lane })` does what `run.stop()` does for every run on `lane` (default the main lane), for runs whose
  handles were not kept: each keeps the pose it reached, and a waiting one never starts. A lane the element does not
  have changes nothing.
- `element.pose()` is the pose the element has at the clock's now, in the middle of its motion too; after it is removed,
  the last one drawn. For a page that must know where something shows, such as a target to land on.
- `element.runs()` lists the runs the element holds at the clock's now, oldest first, as
  `{ lane, move, at, state }`: `move` is the move function's name (`"anonymous"` without one), and `state` is
  `"waiting"` (before `at`), `"running"`, `"ended"` (the move returned `null`) or `"stopped"`. A run a later run has
  fully taken over, or a release has emptied, leaves the list. Reading it changes no pose; it is not a callback.
- When a move returns `null`, its pose at the last whole ms it returned one stays. The moves below land exactly on
  their end pose, so a finished `springTo` sits exactly on `to`.
- `run(move, params, { reduced: "play" })` plays the run also with reduced motion on (Reduced motion).
- `run(move, params, { at })` starts at clock time `at` (an `at` in the past starts now). Before it starts, `change`
  replaces its params and `stop` cancels it. Time motions against each other with times the app computes:
  `card.run(arc, params, { at: engine.time().current + i * 80 })`. There are no end callbacks. An element made now for a run
  `at` later shows its rest pose until then (`opacity: 0` in the rest pose waits unseen), and `remove()` before `at`
  takes it out without the run.
- `element.cut()` marks the element's next written pose as a deliberate cut: the engine calls `writer.cut?.(node)`
  before writing that pose in the next tick, and the motion and page checks split the element's frames there. Every
  element derived from it, transitively, is cut in the same tick.
- `remove()` with no exit takes the node out at the next frame. The node keeps its attributes; after `remove`, calls
  on the element do nothing. Hand each node to the engine once.
- `remove({ at })` and `remove(exit, params, { at })` start the removal at clock time `at`, as `run`'s `at` (an `at`
  in the past is now); calls before `at` act as without it, and a second `remove` while one waits does nothing.
- `remove({ now: true })` takes the node out at the next frame even while an exit plays or a removal waits: the exit
  is dropped where it is, so a second press can cut the first short. It takes no exit and no `at` (a `RangeError`).
- A move that throws loses its run. From `run`, `change` or `remove` the call is undone and throws. In a frame, that
  run is dropped as if it never ran, every other element still draws, and the frame throws the error once after it
  finishes; under `value.set` the value keeps the new number and the `set` throws once. The dropped run's `change`
  and `stop` do nothing; a follower of a throwing leader keeps following what is left of it. The frame that drops it
  is the first to reach the time it throws at, so frames before the drop differ between frame rates.
- A writer that throws is not caught: the frame stops at that element, later elements are not written, and the
  error leaves the frame. The loop draws again at the next call that changes a run or a value.

## Lanes

A run goes in lane `main` unless it names another. Runs in one lane re-aim each other; runs in different lanes
combine.

```js
card.lane("hover", { mode: "replace", order: 2 });
card.run(springTo, { to: { scale: 1.1 } }, { lane: "hover" }); // pointer enter
card.release("hover", { ms: 200 });                             // pointer leave
card.run(sway, { amp: 4 }, { lane: "wobble" });                 // an undeclared lane adds
```

- `element.lane(name, { mode, order?, weight? })` declares a lane: `mode` is `"replace"` or `"add"`, `order` places
  it, `weight` (default 1) is a number or an engine value. A run naming an undeclared lane makes it an `add` lane.
- Lanes compose from the lowest `order` up over the rest pose; `main` is `{ mode: "replace", order: 0 }`, and a lane
  declared without an order goes above those before it.
- A `replace` lane blends its properties over what is below: `below + (lane - below) * weight`. An `add` lane
  combines into what is below: `scale`, `scaleX`, `scaleY`, `scaleZ` and `opacity` multiply, other numbers add.
- `weight` is 0 to 1, a number or an engine value. Declaring a lane again changes its mode and order and keeps its
  weight unless given.
- A run starts from its own lane's pose and speed; a property its lane has not written starts from what is below in
  a `replace` lane and from 0 (1 where it multiplies) in an `add` lane.
- `release(lane, { ms, at?, ease? })` fades the lane out starting at `at` (an `at` in the past starts now) and then
  empties it, with no jump. A run started in it during the fade brings it back at the same rate. `ease` is a curve from
  `ease`, `springEase` or your own; without one it fades evenly.

## Moves

A move is `(t, start, params, world) => pose | null`: `t` is ms since the run started, `start` is
`{ at, pose, speed, mode }` (speed in units per second, `mode` the run's lane mode), and it returns `null` once
finished and for every later `t`. `world.poseOf(element, time)` returns `element`'s composed offset pose at clock time
`time`; a clock run reads another element at `start.at + t` (a value run has no clock time and does not follow), and
it throws for times older than the last frame minus 1 ms or for follow loops. `world.reduced` is whether reduced motion
is on (Reduced motion). The keys it returns at `t = 0` are the
properties it moves, the same keys at every `t`, and `start` holds every one of them: a key that neither the lane, a
lane below it nor the rest pose has written starts at its identity (1 for the scales and `opacity`, 0 otherwise) at
speed 0, so a `scale` the rest pose leaves out starts at 1. In an `add` lane the pose is an offset whose neutral is
each key's identity. It is pure; draw random numbers in the app with `seeded(seed)` and pass them in. A move that never
returns `null` keeps the engine drawing until the run is stopped, taken over or released (`follow` lets it rest once it has
caught a target that is still).

```js
const sway = (t, start, { amp }) => ({ rotate: amp * Math.sin(t / 200) });
const nudge = (t, start, { by, ms }) => (t > ms ? null : { x: start.pose.x + by * Math.min(1, t / ms) });
```

`springTo`, `kick`, `arc`, `throwOut`, `glide`, `snapTo` and `follow` carry the speed the element already had; `easeTo`
sets its own.

**A turn** (`rotate`, or any key that comes round) goes to its number the long way unless told: from 350 to 10 is 340
degrees back. `wrap: { rotate: 360 }` on `springTo` and `easeTo` takes the short way, and lands on 370.

<!-- moves: written from the source by npm run reference -->

- **`springTo`** `{ to, wrap?, stiffness?, damping? }`. Springs each property of `to` there, from where it is and as fast as it is moving. `to`: Where each named property goes. `wrap`: Keys that come round, each with its full turn (`{ rotate: 360 }`): they go to `to` the short way. `stiffness`: Pull towards the target per second squared, per unit away; above 0. Default 170. `damping`: Drag on the speed per second; above 0. Default 26.
- **`easeTo`** `{ to, ms, ease?, wrap? }`. Eases each property of `to` there over `ms`, from where it is; it sets its own speed. `ms`: How long it takes, in ms; above 0. `ease`: A curve from `ease`, `backEase`, `springEase` or `cubicBezier`, or any (u) => number; default `ease.cubicInOut`.
- **`arc`** `{ to, ms, height }`. Travels to `to` over `ms` along a path lifted by `height`, leaving at the speed it had and arriving at rest. It always moves `y`, so it takes `y` over even when `to` has none. `to`: Where each named property goes; a `y` left out stays where it is, but the path still lifts. `height`: How far the path's middle sits off the straight line toward negative `y`, in `y`'s units: up on the DOM; a Three.js lift, `y` up, is a negative height.
- **`kick`** `{ speed, rest?, stiffness?, damping? }`. Adds `speed` to each named property's speed and springs it to `rest`: its identity in an `add` lane, where it began in a `replace` lane. A knock that rings and settles. `speed`: Units per second added to each property's speed; the spring brings it back to its rest. `rest`: Where a kicked property settles. Default: its identity in an `add` lane, where it began in a `replace` lane. Keys not in `speed` are ignored.
- **`shift`** `{ by, stiffness?, damping? }`. Adds `by` to `x` and `y` at the start and springs each back to 0, keeping the speed it had. `by`: Offset in px added to `x` and/or `y` at the start, then sprung back to 0.
- **`throwOut`** `{ vx, vy, ms, gravity?, spin?, fade? }`. Flies off from where it is with its own speed plus `vx`, `vy`, falling under gravity, turning by `spin` and fading out, over `ms`: an exit for `remove`. `vx`: Speed added to the element's own in x, in px per second. `vy`: Speed added to the element's own in y, in px per second; up is negative. `ms`: How long the throw lasts, in ms; above 0. `gravity`: Pull down in px per second squared; default 1200. `spin`: Turn in degrees per second, added to the element's own; default none. `fade`: Whether opacity falls to 0 over the throw; default true.
- **`glide`** `{ props?, slowing?, min?, max?, stiffness?, damping? }`. Slides on at the speed each key had and slows to a stop, as a thrown thing on a table. Past `min` or `max` it springs back to that edge. `props`: The keys that glide; default `["x", "y"]`. `slowing`: ms in which it loses about two thirds of its speed; above 0. More goes further. Default 325. `min`: The lowest each named key may end at. A glide that runs past it springs back to it. `max`: The highest each named key may end at. A glide that runs past it springs back to it.
- **`snapTo`** `{ stops, slowing?, stiffness?, damping? }`. Springs each key of `stops` to the stop nearest to where a glide would end, at the speed it had: a flick goes to the next one, a slow drop to the closest. `stops`: For each key, the places it may land on, in any order. `slowing`: ms in which the glide that picks the stop loses about two thirds of its speed; more lets a throw skip more stops. Default 325.
- **`carry`** `{ prop, from?, scale?, band? }`. Moves `prop` by the value it runs on, from where it was: the run of a drag, a wheel or a key press. Give it `time: value`. `prop`: The key the value moves. `from`: Where the key is while the value reads 0; default where it was when the run started. `scale`: Units of the key for each unit of the value; default 1. `band`: Edges it stretches past instead of stopping at. Default none.
- **`follow`** `{ target, offset?, ms?, props? }`. Joins `target`'s pose plus `offset` over `ms`, from where the element is and as fast as it moves, then stays on it through every re-aim of the target. It never ends, and once it has caught a still target the page rests; for a clock run, not a value. `target`: The element to follow. `offset`: Added to the target's pose, including any difference between the two elements' layout places. `ms`: How long the catch takes, in ms; 0 or more. Default 200. `props`: The properties followed; default `x` and `y`.
- **`oscillate`** `{ by, ms, phase?, fromRest? }`. Swings each property of `by` around its start value on a sine wave of period `ms`; never ends. With a `phase`, it starts at the start pose and reaches the phase's place within a quarter period. `by`: Peak offset added to each named property's start value. `ms`: Period of one full cycle, in the run's time units; above 0. `phase`: Starting share of the period; default 0. `fromRest`: Blend `phase` in over the first quarter period, so the swing starts at the start pose; default true. false starts at `phase`'s share at once, a jump from the start pose.
- **`keyframes`** `{ stops, smooth? }`. Eases through ordered `stops`, holding omitted properties, until `last.at + 1`, then `null`. `stops`: At least one `{ at, to, ease? }`: the pose `to` reached at `at` (run time units, never below the stop before), eased from the stop before with `ease`, default linear. `smooth`: Monotone cubic through each key's stops; `true` ends at rest, `{ end: "moving" }` keeps the last span's slope. Cannot be combined with `stop.ease`.
- **`along`** `{ path, ms, ease?, rotate? }`. Travels `path`'s shape from the element's current pose at even speed over `ms`, optionally turning `rotate` by the heading change since the path's start. `path`: The path to travel, built with `path()`. `ms`: How long it takes, in the run's time units; above 0. `ease`: Curve applied to progress; default `ease.linear`. `rotate`: Whether to turn `rotate` by the heading change since the path's start; default false.

Spring moves: A unit-mass spring. It rings when damping is below `2 * sqrt(stiffness)`; the defaults, 170 and 26, sit just under that: no visible ring, settled to the eye in about half a second.

- `ease`: Curves, each `(u) => number`: `linear`, `sineIn`, `sineOut`, `sineInOut`, `quadIn`, `quadOut`, `quadInOut`, `cubicIn`, `cubicOut`, `cubicInOut`, `quartIn`, `quartOut`, `quartInOut`, `expoIn`, `expoOut`, `expoInOut`, `backIn`, `backOut`, `backInOut`, `elasticOut`, `bounceOut`, `bounceIn`.
- `loop(move, options)`: Repeats `move` every `options.ms` (`{ ms }`, in the run's time units) from the run's start; never ends. Where `move` has ended before `ms`, it holds `move`'s last pose until the next round.
- `scrub(move, options)`: Clamps `t` to `[0, options.ms]` (`{ ms }`) so a value-driven run never ends and plays backwards when the value falls; throws if `move` returns null inside `[0, ms]`.
- `stepped(move, options)`: Asks `move` at `start.at + t` rounded down to a global grid of `options.fps` frames per second.
- `path(data)`: Reads SVG path data or cubic Béziers and builds the arc-length table once for `along`. Throws a `RangeError` for malformed data, an empty path, or more than one subpath.
- `stagger(i, count, options)`: Returns `each` times item `i`'s distance from `from` among `count` items.
- `backEase(options)`: A back curve that pulls back by `amount` before it goes (`"in"`), overshoots by it as it ends (`"out"`), or both (`"inOut"`); `amount: 0` is the cubic.
- `cubicBezier(x1, y1, x2, y2)`: A CSS `cubic-bezier(x1, y1, x2, y2)` curve from (0, 0) to (1, 1): `x1` and `x2` in [0, 1], `y1` and `y2` may overshoot.
- `springEase(options)`: A spring from 0 settling on 1, fitted to the span; lower `damping` rings more. As `easeTo`'s `ease` it overshoots and settles within `ms`.
- `springFeel(ms, bounce)`: `stiffness` and `damping` for a spring that looks done after about `ms`. `bounce` 0 goes straight there, up to 1 rings more, and below 0, down to -1, creeps in.
- `landing(from, speed, options)`: Where a glide from `from` at `speed` (units per second) comes to rest: the nearest of `stops`, when given.
- `rubberBand(value, band)`: `value`, held back past `band`'s `min` and `max`: the further it is pulled, the less it follows, and it never gets more than `give` past the edge.
- `unband(shown, band)`: The value that `rubberBand` shows at `shown`, so a stretch can be caught and pulled on from there.
- `seeded(seed)`: Repeatable random numbers from 0 up to 1 for a seed, so a scattered scene is the same each run; use it, never `Math.random()`.
- `mix(from, to, share)`: The number `share` of the way from `from` to `to`.
- `clamp(value, min, max)`: `value` in `[min, max]`; `NaN` propagates.
- `wrap(t, ms)`: `t` wrapped into `[0, ms)`, so `0` and `k * ms` give the same bits.
- `spring(offset, speed, seconds, options)`: Where a spring is, `seconds` after it left `offset` from its goal at `speed`, and how fast it goes.
- `springMemory(options, rest)`: Seconds until what a spring was doing shrinks below `rest` of its size, at half its decay rate to cover ringing.
- `project3d(point, lens, stage)`: Where a world point lands on `stage`, in px from its top left; `visible` is false behind `lens`.
- `unproject3d(point, lens, stage, depth)`: The world point that `project3d` draws at `point` on `stage`, `depth` along the view from `lens`.
- `viewSize3d(lens, stage, depth)`: Visible world-unit width, height, and units per CSS px at `depth` in front of `lens`.
- `EULER_ORDER_3D`: `"ZXY"`. Three.js Euler order matching `Rz(rotate) * Rx(rotateX) * Ry(rotateY)`.

<!-- end of moves -->

In `keyframes`, each stop's ease starts from rest, so speed drops to 0 at an inner stop; pass `smooth: true` (or
`smooth: { end: "moving" }`) to carry speed through stops on a monotone cubic. Two fades on one element whose spans
overlap take one run per property.

Physics between elements (collisions, contact, stacking) is not covered: a step that carries state from frame to
frame would break seek, replay and the same frames at any frame rate. A move computes a burst directly, each piece on
its own ballistic arc that bounces off a flat floor from its last landing. A real collision can be simulated ahead of
time into `keyframes` or a `path`, which seek.

## Rigs

`gerak/rig` builds 2D joint chains as derived elements (`engine.derive`), so every joint is a node that seeks, replays
and is seen by `check`. 3D rigs are not covered.

- `rig(engine, driver, { joints, ik? }, nodeOf)` from `gerak/rig` returns an `Element` per joint by name. Each joint
  is `{ name, parent?, length, rest }` (a parent comes before its children; `rest` and all angles are in degrees from
  +x toward +y, clockwise on screen). `driver` carries `x`, `y` (chain start), `rotate` (base angle), and one key per
  joint name added to `rest`; each joint's pose is `{ x, y, rotate }` at its end point and absolute angle. Optional
  `ik: { upper, lower, target, bend: "cw" | "ccw" }` solves two chained joints from rest each frame toward a point
  `{ x, y }` or another `Element`, ignoring their driver keys (`bend` picks the elbow side; unreachable targets leave
  both joints straight toward `target`).

## Values

`engine.value(n)` is a number the app provides (scroll, slider, drag); `value.set(n, { jump? })` changes it, `value.current`
reads it, and `value.speed` reads its rate of change in units per second from sets in the last 100 ms (only at or after
the latest `jump`). With `{ jump: true }`, every smoothed follower lands on `n` at once with speed 0, the value's speed
resets to 0, and every element using the value or a follower is marked as a cut for that tick. `run(move, params, { time: value })` drives the move by the number instead of the clock: `t` is the
number, and the run ends at the `set` that makes the move return `null`, resting at the number before; `scrub(move, { ms })` keeps it from ending, so the move plays backwards when
the number falls. A run started at the same time as the `set` that ends it has no number before and rests at its
start pose. Every `ms` and `at` of a value run is in the number's units. Value runs let the loop sleep
between `set` calls. A clock run that takes over from a value run (or from a follower of one) starts at the value's
speed through the move. A lane's `weight` can be a value.

- `value.set(n, { jump? })` changes the number at the clock's now; `jump` lands every smoothed follower on `n` at
  once, as above.

`engine.smooth(value, { stiffness?, damping? })` is a read-only value (a `Signal`: `current` and `speed`, no `set`)
that springs after `value`: at each `set` it heads for the new number from where it is and as fast as it moves,
and lands on it exactly. The spring is the one `springTo` uses, with the same defaults (170 and 26). It is worked
out from the sets and the time, so it reads the same at any frame rate, in a timeline seek and in a replay. Many
elements can share one: a tilt and a parallax on one smoothed pointer, 3D beats on one spring-damped scroll.

```js
const card = engine.element(node, { perspective: 800 });
const pointerX = engine.value(0);
addEventListener("pointermove", (event) => pointerX.set(event.clientX / innerWidth - 0.5));
const pointer = engine.smooth(pointerX, { stiffness: 90, damping: 18 });
card.run((t) => ({ rotateY: t * 20 }), {}, { lane: "tilt", time: pointer });
card.run((t) => ({ x: t * 24 }), {}, { lane: "parallax", time: pointer });
```

A smoothed value drives a run and weights a lane as a value does, and the loop runs until it lands. It never ends a
run: a move it drives returns a pose for every number (wrap a timed move in `scrub`), and one that returns `null`
throws. The app's own value stays unsmoothed beside it, for `scroll.cross` and for reads that must not lag.

`engine.watch(signal, fn)` calls `fn(value)` once per tick in which the signal's value changed, after the poses are
written and before the writers flush; the first tick after `watch` calls it with the current value, and a tick with no
change never calls it. A tick in which a watch fired flushes the writers even if no pose was written. A watched
smoothed value keeps the loop ticking until it lands, and `engine.time()` keeps it ticking always. `watch` returns a
function that stops it. A `fn` that throws is stopped; the other watches and the flush still run, and the error is
rethrown after the tick. `fn` writes no pose and adds no call, so `record` and `replay` see the same poses with or
without it.

`engine.cross(signal, at, listener)` calls `listener("forward")` when `signal` goes from below `at` to `at` or above,
and `"back"` when it goes from `at` or above to below `at`; never at creation. On a `Value`, it fires inside `set`
after the value has changed. On a smoothed signal or `engine.time()`, it fires in the tick the sampled value passes
`at`, where `watch` fires. One `set` or tick that passes several points fires them in pass order (ascending rising,
descending falling; ties in add order). A throwing listener is removed; the others still run and the first error is
rethrown. Returns a function that stops it.

- `derive(node, inputs, fn)` (on `engine`): makes an element whose pose in each tick is `fn(...poses)` of its `inputs`'
  poses in that same tick, with rest `fn` of their poses when made. `fn` must return the same keys every time, as a
  move must.
  **`fn` reads nothing but the poses it is given.** It is called again only when one of them changed, so if it also
  reads a variable, the window size or the scroll, the element stays where it was after that changes, until an input
  next moves. Nothing throws. Bring such a number in as an input: an element whose pose
  carries it.
  ```js
  // Wrong: after a resize the badge stays where it was until the card moves.
  engine.derive(badge, [card], (c) => ({ x: Math.min(c.x ?? 0, stage.clientWidth - 80) }));
  // Right: the stage's element carries the width, so a resize moves the badge.
  const width = engine.value(stage.clientWidth);
  addEventListener("resize", () => width.set(stage.clientWidth));
  const size = engine.element(stage);
  size.run((t) => ({ width: t }), {}, { time: width });
  engine.derive(badge, [card, size], (c, s) => ({ x: Math.min(c.x ?? 0, (s.width ?? 0) - 80) }));
  ```
  On the DOM writer `width` is only a CSS variable (`--width`) on the stage; it does not size it.
  A window that slides over content that stands still is a derived element too: the content takes the opposite pose in the
  same frame, `engine.derive(content, [frame], (f) => ({ x: -(f.x ?? 0), y: -(f.y ?? 0) }))`.
  A derived element asks for no frames of its own, so the page sleeps while its inputs rest. It runs in `main`; other
  runs on the derived element go in their own lanes. Empty `inputs` or an input from another engine throws a
  `RangeError`; a loop through another run (such as an input following the derived element) throws the engine's loop
  error. Remove a derived element before its inputs.
- `deriveAll(nodes, inputs, fn)` (on `engine`): makes an element of each node, whose poses `fn(...poses)` returns
  together, in the order of `nodes`; it returns the elements in that order. Use it for what is laid out as one, such as
  the letters of a word or the cards of a fan: `fn` runs once a frame for all of them, where a `derive` for each would
  work the whole word out again for every letter. Everything said of `derive`'s `fn` holds; another number of poses
  than nodes throws a `RangeError`.
  ```js
  engine.deriveAll(letters, [page, finger], (p, f) => layOut(word, p.width, f.x)); // one pose for each letter
  ```
- `group()` (on `engine`): makes an empty set of elements to derive from while members come and go, such as the pieces
  a visitor has picked. It is an input like an element (`derive(node, [page, pieces], fn)`), and `fn` gets the poses of
  its members as one array, in the order they joined, empty when there are none. `group.join(element)` and
  `group.leave(element)` show in the next frame; a removed element leaves by itself. A member that joins changes what
  `fn` returns in one frame, so let it count for nothing where it joins (far away, or with a weight of its own that
  starts at 0) to keep the motion smooth. The same when it goes: bring the weight to 0 with a run and
  `remove({ at })` after it, since an exit holds still with reduced motion and then goes all at once.
  ```js
  const pieces = engine.group();
  engine.deriveAll(letters, [pieces], (at) => letters.map((_, i) => makeWay(homes[i], at)));
  pieces.join(engine.element(node, { x: 0, y: 0 })); // made and picked long after the letters
  ```

`engine.time()` is a read-only value of the engine clock's time in ms (`speed` 1000), the same object on every call,
for a uniform that runs with time; a manual clock moves it. It cannot be a run's `time` or a lane's `weight`: passing
it throws a `TypeError`.

```js
engine.watch(engine.time(), (ms) => (material.uniforms.uTime.value = ms / 1000));
```

- `pausableTime({ running? })` (on `engine`): makes a time of its own, in ms from 0, with `current`, `speed`,
  `running`, `pause()` and `resume()`; it runs from the start unless `running` is false. A run on it
  (`run(move, params, { time })`) takes its `t` from the ms that time has run since the run started, so it holds its
  pose while the time is paused, lets the page rest, and goes on from there with no jump. `at` stays a clock time.
  It is for ambient motion that nobody sees for a while. `watch` and `cross` take it; a lane's `weight` and `smooth`
  throw a `TypeError`. A move that reads another element (`follow`) needs the clock, so do not run it on one. After a
  pause, a `stepped` move steps between the clock's grid frames, so the motion check needs its keys in `steps`.
- `pauseWhenHidden(time, element)` from `gerak/dom` pauses a pausable time while `element` is off screen or the tab is
  hidden, and resumes it after; a time the page had already paused stays paused. Give it a container that stays in
  place, not the element that moves: one that moved itself off screen would never come back. Returns a function that
  stops it.

```js
const ambient = engine.pausableTime();
leaf.run(oscillate, { by: { rotate: 6 }, ms: 4000 }, { time: ambient });
pauseWhenHidden(ambient, document.querySelector("#garden"));
```

The Three.js writer renders only on a tick it wrote, so a `watch` that sets a uniform must also make the renderer
draw: `renderOnce` in `gerak/three` gives a `mark()` for that (see 3D, `renderOnce`).

## Scroll

```js
import { scrollValue, reducedMotion, ready } from "gerak/dom";

const scroll = scrollValue(engine, { section: chapter, span: "pin" }); // scroll.value runs 0 to 1
title.run(scrub(keyframes, { ms: 1 }), { stops: [{ at: 0.5, to: { y: -40 } }, { at: 1, to: { opacity: 0 } }] },
  { time: scroll.value });
scroll.cross(0.5, (direction) => (direction === "forward" ? openPanel() : closePanel()));
```

- `scrollValue(engine, { container?, section?, span?, axis? })` sets a value to how far the page (or `container`) has
  scrolled, from 0 to 1, only when that number changes, on scroll and when the container, section or page resizes.
  `axis` is `"y"` (default) or `"x"` for sideways scroll. Without `section` it is the whole scroll range. With `section`, `span: "pass"` (default) runs
  from the section's top entering the view's bottom to its bottom leaving the view's top; `span: "pin"` runs from its
  top meeting the view's top to its bottom meeting the view's bottom, the stretch a `position: sticky` child stays
  pinned (a section no taller than the view steps from 0 to 1 when its top reaches the view's top).
- Scroll-driven motion runs on the main thread, in the engine's frames; the browser's compositor (`ScrollTimeline`)
  is not used, so the engine stays the one owner of every pose and `check` sees the frames it composes.
- Moves on it use the number's units: `ms: 1` and `at` from 0 to 1. Wrap them in `scrub` so scrolling back plays
  them backwards.
- `scroll.cross(at, listener)` calls `listener("forward")` when the number reaches `at` from below and
  `listener("back")` when it falls below it again, never at creation; it returns its unsubscribe. `scroll.stop()`
  removes its listeners.
- `scroll.onChange(listener)` calls `listener(n)` at once and then in each scroll event that changes the number, before
  the frame is drawn, so a value it sets shows in that same frame. Use it to feed a motion module's scroll input:
  `scroll.onChange((n) => motion.progress(n))`. `engine.watch` runs after the frame's writes, so a value set there
  draws one frame late. A listener that throws is removed. It returns its unsubscribe.
- `ready(promise)` makes `gerak check`, `replay` and `render` wait for `promise` before the first frame (fonts and
  the network are already waited for). Call it while the page loads; a rejected promise is a page error, and the
  tools give up after 15 s. A page that is not ready after half a second gets animation frames while the
  tools wait, so its loading screen plays to its end. How many depends on the machine: motion that goes on from the
  loading screen may be at another point in each pass, so start the page's own motion when it is ready.

## Reduced motion

Some visitors ask their device for less motion, because movement makes them ill. One line honours it for the whole page:

```js
import { obeyReducedMotion } from "gerak/dom";
obeyReducedMotion(engine); // before the first run
```

- `obeyReducedMotion(engine)` from `gerak/dom` follows the visitor's setting (`prefers-reduced-motion`), also when they
  change it with the page open. It returns a function that stops following it.
- `engine.reduceMotion(on)` turns it on or off by hand, for a switch on the page.
- `engine.motionReduced()` is whether it is on now.
- While it is on, a run on the clock shows its end at once, at its own `at`; one that never ends holds where it was; an
  exit leaves from where it stands; and a `release` is done at once. `opacity` still changes over time, so things fade in
  and out. No move needs to know: a page is written once, for everybody.
- What the visitor moves goes on: a run on a value (scroll, a drag) plays, `engine.smooth` lands at once, and `follow`
  sits on its target. A throw lands where it would have ended.
- `run(move, params, { reduced: "play" })` plays one run all the same. Keep it for motion that says something words do
  not, and keep it small.
- A move that reads another element (`world.poseOf`) is left alone, since what it reads is still already. If it also moves
  by itself, let it ask `world.reduced`.
- `reducedMotion()` from `gerak/dom` is whether the visitor asks for it now, for what is not the engine's: a video that
  plays by itself, a smooth scroll.
- **Checking it:** `"reduced": true` in a motion script, and `npx gerak check . index.html script.json --reduced` for a
  page, name what still moves by itself.

## Dragging

```js
import { createHand, snapTo } from "gerak/moves";
import { drag } from "gerak/dom";

const hand = createHand(engine, card);
drag(cardNode, hand);                                  // picked up, moved, let go: it goes back to what it was doing

const sheetHand = createHand(engine, sheet, { axis: "y", band: { y: { min: 0, give: 80 } } });
drag(sheetNode, {
  ...sheetHand,
  drop: () => sheetHand.drop(snapTo, { stops: { y: [0, 300, 600] } }), // lands on the stop it was thrown at
}, { axis: "y" });
```

- `drag(node, target, { axis?, hold? })` from `gerak/dom` lets a mouse, a finger or a pen drag `node`. It calls
  `target.grab(at)`, `target.move(dx, dy, at)` with the px gone since the grab, and `target.drop(at)`; `at` is a `DragPoint`
  (`x` and `y` in the view, `pointer`, `cancelled`). It returns a function that stops it. A hand is a target, and so are a
  page's own functions (a slider that sets a value).
  - A press that does not move stays a click, and a drag makes none. A mouse picks up after 3 px.
  - A finger picks up after it rests for `hold` ms (default 200); before that a swipe scrolls the page. With `axis`, a
    swipe along it also picks up at once, and one across it scrolls: `"x"` for a carousel, `"y"` for a sheet. `hold: 0`
    without an `axis` picks up at once and never scrolls, for a small thing on a page.
  - Letting go while it moves throws, at the speed it had, also when the browser was late with a frame. A pointer that
    rested for 40 ms before it let go puts down.
  - It sets `touch-action` and turns text selection off on `node`, and puts both back when it stops. An `input` inside
    `node` works as before.
  - Dragging is no use to a keyboard: give every drag a button or a key that does the same.
- `createHand(engine, element, { lane?, axis?, band?, back? })` from `gerak/moves` picks `element` up and moves it on top of
  whatever else moves it, so what floats can be caught and thrown while it floats. It touches no DOM, so a motion module
  can use it.
  - `hand.grab()` takes the element from where it shows, mid-flight too. `hand.move(dx, dy)` puts it that far from there, in
    the element's own units (in Three.js, `hand.move(dx * unit, -dy * unit)`). `hand.held` says whether it holds it.
  - `hand.drop()` lets go at the speed it has, and gives the element back to its other motion over `back`
    (`{ ms, ease? }`, 600 ms with a small bounce).
  - `hand.drop(move, params)` lets go into a move: `glide` slides on, `snapTo` lands on a stop, `springTo` goes to a place.
    The element then stays in the hand's lane (`hand.lane`, `"hand"`), above its other motion. Move it on with
    `element.run(move, params, { lane: hand.lane })`, or give it back with `element.release(hand.lane, { ms })`.
  - `band: { x: { min, max, give } }` stretches past an edge like a list on a phone, at most `give`. `axis` moves one key
    only.
- **Knowing where it will land** (to mark the slot or load the next page): `landing(from, speed, { slowing?, stops? })`
  gives the number `glide` and `snapTo` end at. Before the drop, `landing(card.pose().x, hand.speed.x, { stops })`.

## On a phone

Motion that is right on numbers can still stutter on a phone, and no tool on a computer shows it. Have the page tell:

```js
import { createDomWriter, createFrameClock, createFrameRecorder, showFrames } from "gerak/dom";

const looking = new URLSearchParams(location.search).has("frames");      // open the page with ?frames
const recorder = looking ? createFrameRecorder(createFrameClock(), { part: () => sectionInView() }) : undefined;
const engine = createEngine({ clock: recorder?.clock ?? createFrameClock(), writer: createDomWriter() });
if (recorder !== undefined) showFrames(recorder);
```

- `createFrameRecorder(clock, { part? })` from `gerak/dom` wraps the page's clock (`recorder.clock` goes to `createEngine`)
  and notes the time between every two frames in a row that the engine drew, so a page at rest counts for nothing. `part`
  names the part of the page that shows. `recorder.report()` is a `FrameReport`: `usual`, the screen's own ms for a frame;
  `parts`, each with `frames`, `late` (the share over 1.5 times the usual), `median`, `worst` and `script` (ms the engine
  and its writers took in a frame); and `slowest`, the ten latest frames, each with the script that held it up (`cause`),
  which only Chromium tells. `clear()` forgets what it saw; `stop()` ends the noting and `start()` begins
  it again. It keeps the browser drawing while it notes, so stop it, or leave it out, on the page visitors get.
- `showFrames(recorder)` shows the report in a corner of the page once a second, out of the way of a finger; returns a
  function that takes it away.

**Reading it:** late frames with a large `script` are the page's own work: fewer elements, `deriveAll` for what is laid out
together, less in a `derive`. Late frames with a small `script` are the browser drawing, which this helps:

- **Moving, turning, scaling and fading are cheap** when the node has a layer of its own (`will-change: transform` in the
  CSS); a new size, a filter, a shadow or a `clip-path` that changes is drawn again in every frame. Bake shadows and masks
  into the picture. A picture squeezed or turned over a long stretch may be drawn again all the same: put it on a canvas
  once and move the canvas.
- **What fades over the page needs its own layer** (`will-change: opacity` in the CSS), or all below it is drawn again.
- **What appears all at once** is drawn in that frame: `writer.drawing(node, "ahead")` a moment before. Waiting just off
  screen does not draw it.
- **What an opaque panel covers** still takes memory: `writer.drawing(node, "none")` once the panel is over it. Too little
  memory shows as parts that are missing. `"none"` (`visibility: hidden`) frees GPU drawing memory only, not network
  downloads or image decoding; hold off-screen `<img src>` and CSS `background-image` / `mask` URLs back with
  `data-src` / `[data-warm]` or lazy mounting.
- **First frame:** split boot into two stages. Mount only what shows at initial scroll (`v = 0`), reveal the opening
  DOM text and LCP element immediately, and dynamically `import()` later scenes (keeping an upfront path for deep links
  and restored scroll). Fade loading overlays with `opacity` only rather than animating `visibility`.
- **3D and the first frame:** load Three.js on the first input, with a picture or DOM in its place until then, before
  making the scene simpler. Simplify only what has to be live in the first frame. `lensOf` imports Three.js; `project3d`,
  `unproject3d` and `viewSize3d` do not, so they can place the picture. The `gerak` skill's 3D page has a whole example.
- **The address bar comes and goes in the middle of a scroll,** and the height with it. Lay the page out for the height
  with the bar (`100svh`), let what fills the screen or waits below reach the height without it (`100lvh`), and do not lay
  out again on such a `resize`.
- **A swipe is never straight.** `touch-action: pan-y` on something to pick up gives a slanted swipe to it, and the page does
  not scroll. `drag` picks up after a rest instead.

## Layout

- `place(node, origin?, { drawn? })` from `gerak/dom` returns `{ x, y }`, the centre of `node`'s layout box in page coordinates
  (`getBoundingClientRect` centre plus `scrollX`/`scrollY`), with `node`'s own inline `transform` removed and
  restored during the call (an SVG `transform` attribute stays counted; ancestors' poses stay counted). With `origin`,
  both nodes' inline `transform`s are removed together and the point is in px from `origin`'s content-box top left
  (inside its border). With `place(node, origin, { drawn: true })` (`origin` may be `undefined`), `node`'s own inline
  `transform` stays counted, so the point is where `node` shows, for aiming at a node gerak has moved or scaled;
  `origin`'s is still removed. Read `place` on setup, resize or scroll, never inside a move.
- `relayout(engine, elements, change, { lane?, stiffness?, damping? })` from `gerak/dom` measures `place` of each
  connected element's node before and after `change()`, subtracts the move of each node's nearest ancestor in
  `elements`, runs `shift` with `by` the opposite on `lane` (default `"layout"`, an `add` lane when new) for every
  element that moved at least 0.01 px in `x` or `y`, and calls `engine.draw()`.
- A second `relayout` mid-travel adds to what is left because `shift` adds `by` (`{ x?, y? }`) to the lane's pose at
  the start and springs each axis back to 0 with the speed it had.
- `engine.draw()` composes and writes every element at `clock.now()` (with the tick's guard and flush) without
  clearing a scheduled tick and without emitting a `Call`.
- **Ancestor limit:** `place` and `relayout` measure page px, so `place(b) - place(a)` and `relayout` match local
  `translate` only when no ancestor is scaled or rotated.
- **A layout that changes with the window** (a page; a reel's stage keeps its size): the layout is the parent and the
  motion is the child. The page owns a container for each place an object rests in, a CSS box for a DOM node or a
  Three.js `Group` for an object, and moves and scales the container itself on resize; the engine never writes it.
  The engine moves the object inside, in the container's units: a DOM pose is a transform inside the box, and a
  Three.js pose is an offset from the object's rest under its parent. A resize then changes no run. Only a run that
  travels from one container's place to another's reads layout numbers: give them in its params and call
  `run.change(params)` when they change. `check` reads the drawn box, so an object in a container is followed like
  any other.

## 3D

- `createThreeWriter({ render, view?, custom? })` from `gerak/three` writes `Object3D` poses (`three` is an optional
  peer dependency; `gerak/browser` leaves it out):
  - **Custom keys:** `custom: { [key]: (object, value) => void }` (`ThreePropertyWriter`), plus `writer.addCustom(writers)`
    on `ThreeWriter` to register or replace custom keys after creation. A custom key goes to its
    function only, never read as a transform or opacity; one named like a built-in (`x`, `opacity`) replaces it, so
    that built-in reads as absent and a custom `opacity` leaves materials and `visible` untouched. The function is
    called only when the value differs from the last one written for that object, and never for a non-finite value.
    When a pose stops carrying the key, it is called once with the value of the object's first write carrying it, never
    `undefined`; put a uniform's resting value in the element's rest so it is never dropped. A uniform's home
    (`material.uniforms.uHorizon.value`, an object field) is the function's choice.
  - **Rest:** the first write captures `position`, `quaternion` and `scale`; poses are offsets from rest,
    so `engine.element(object, {})` leaves the object where the app put it.
  - **Transform:** every write sets from rest (dropped keys return to rest). `x`, `y`, `z` add to position in the
    parent's units and axes (`y` up, `z` toward the viewer). `rotateX`, `rotateY`, `rotate` (degrees, order
    `EULER_ORDER_3D` = `"ZXY"`) multiply after rest in the object's own axes (`rotate` counter-clockwise from `+z`);
    non-finite rotations are ignored (stay at rest), matching `x`/`y`/`z`/`scale*` and DOM.
    `scale` × (`scaleX`, `scaleY`, `scaleZ`) multiplies rest scale. Other keys are ignored.
  - **Opacity:** clamps `opacity` to `[0, 1]`; a non-finite `opacity` counts as dropped, and a custom key never
    reaches the reader's opacity. Writing `opacity: 1` (or omitting `opacity`) leaves `mesh.material` uncloned. Cloning
    runs only once effective opacity drops below `1`, cloning every material of the object's meshes (`Material[]`
    element by element) while skipping any descendant this writer also writes. Only `Mesh` materials fade; `Points`,
    `Line` and `Sprite` only hide at 0. Each clone gets `opacity = captured * u` and
    `transparent = captured || u < 1` (setting `needsUpdate` when `transparent` changes). Once captured, returning to
    `1` restores the captured opacity and transparency on that single clone without re-cloning; if the app replaced
    `mesh.material` while opaque (`1`), the stale clone is released without re-cloning until the next fade below `1`.
    `detach` removes the object from its parent and disposes its clones.
  - **Draw order while it fades:** Three.js draws opaque objects before see-through ones, and `renderOrder` sorts only
    inside each group. An object below `1` is see-through, so it changes sides with every see-through object that has
    `depthTest: false`, such as a soft shadow with `renderOrder: -1`: the shadow is over the object at `1` and under it
    below. Give the shadow `transparent: false`, `blending: CustomBlending`, `blendSrcAlpha: OneFactor` and
    `blendDstAlpha: OneMinusSrcAlphaFactor`, and it is always under it. `gerak check` does not see draw order.
  - **Visible:** the writer writes `visible` only when an object crosses opacity 0: at `u === 0` it remembers
    `visible` and sets it `false`; once `u > 0` or `opacity` is dropped, it puts the remembered value back, unless
    `visible` is already `true` (the page showed it). Writes that stay at 0 or above 0, and poses without `opacity`,
    never touch `visible`, so the page can show or hide an object the engine moves. Limit: a page that hides an
    object while the writer has it hidden is not told apart from the writer's own hide, and it comes back on.
  - **Flush and resize:** `flush` calls `render()` once per tick that wrote or detached anything. Resizing a canvas
    clears it without a pose change, so call `render()` after `renderer.setSize(...)`.
  - **Keep and dispose:** `detach(object, { keep: true })` leaves an empty `Object3D` at the same child index and keeps
    the captured rest and faded materials. `dispose()` detaches kept objects for good and removes the reader; objects
    still in the scene stay as last drawn.
  - **View:** with `view: { camera, canvas }`, the writer registers a reader (`registerReader`): `gerak check` and
    `gerak replay` follow written objects by `name` at their world position projected onto the canvas in CSS px,
    keyed `name#n` (`n` starts at `0` and counts first writes, matching DOM and canvas, so a model loaded in another
    order keeps its key), and skip them while hidden, behind the camera, or detached. `ownBox` identifies Three.js
    objects through their `is*` prototype flags rather than `instanceof`, so unused object classes tree-shake out of
    consumer bundles.
- `renderOnce(render)` from `gerak/three` returns a writer that writes nothing, plus a bound `mark()`, so
  `render: frame.mark` works. Its `flush` calls `render()` once when `mark` ran since the last flush. Writers sharing a
  renderer take `render: frame.mark`, a `watch` that sets a uniform calls `frame.mark()`, and the page puts the frame
  last: `composeWriters(routeWriters(is, a, b), frame)`. A tick with no write and no mark never renders.
- `lensOf(camera)` from `gerak/three` updates `camera`'s world matrix and returns a `Lens3d` (`x`, `y`, `z`, `rotate`,
  `rotateX`, `rotateY` in `EULER_ORDER_3D` degrees, `fov: camera.getEffectiveFOV()`, `aspect: camera.aspect`) for
  `project3d`, `unproject3d` and `viewSize3d` from `gerak/moves`. It reads those and nothing else, so a camera with a
  view offset (`setViewOffset`) or a film offset is not matched.
- `registerReader(reader, readNode?)` from `gerak` adds a reader that `gerak check`, `replay` and probes call with the
  followed names, and returns a function that removes it. The reader returns, keyed `name#n`, each written node's
  drawn box (centre `x`, `y`, `width`, `height` in viewport CSS px), drawn `opacity`, `hidden`, the last `pose`
  written, the `surface` element that draws it, and `differs`, a reason when what is drawn is not the written pose.
  `readNode(node)` reads one node it wrote.
  `createDomWriter` (by `id`; `differs` on overridden opacity or transform, naming any running CSS transition, CSS
  animation or script animation that sets it, or `display: none` under a shown pose),
  `createThreeWriter` with `view` (`differs` when `visible` is false under a shown pose) and `createCanvasWriter`
  register one each; a custom writer calls it itself:

  ```js
  registerReader((names) => {
    const out = {};
    for (const [node, pose] of written)
      if (names.includes(node.name))
        out[`${node.name}#0`] = { x: pose.x, y: pose.y, width: 20, height: 20,
          opacity: pose.opacity ?? 1, hidden: false, pose, surface: canvas };
    return out;
  });
  ```
- `routeWriters(is, a, b)` from `gerak/dom` routes each node's `write` and `detach` (forwarding `{ keep }`) to `a` when
  `is(node)` holds or `b` otherwise, flushes `a` then `b`, and calls each distinct writer's `dispose` once. For DOM and
  3D in one engine:
  `routeWriters(isDomNode, createDomWriter(), createThreeWriter({ render }))`. DOM poses are px with `y` down and
  `rotate` clockwise; Three.js poses are world units with `y` up and `rotate` counter-clockwise, so convert when
  reading one for the other (`x * unitsPerPx`, `-y * unitsPerPx`, `-rotate`).
- `isDomNode(node)` from `gerak/dom` returns whether `node` is an HTML or SVG `Element` with inline `style` (a type
  guard for `routeWriters`).
- **A DOM node's centre in the scene** (a slot to land on, a button to fly from or to): with
  `stage = { width: canvas.clientWidth, height: canvas.clientHeight }` (CSS px, not the drawing buffer),
  `unproject3d(place(node, canvas), lensOf(camera), stage, depth)` is the world point drawn at the node's centre,
  `depth` along the view. Every depth draws there; `depth` from `project3d(restPos, lens, stage)` puts the point as far
  from the camera as the object's rest. Subtract the object's rest position (when parented to the scene) for its pose.
  `depth` runs along the view, not to a world plane: under a tilted camera, one depth used for several px points puts
  all but one off the plane they stand on. To land on a plane such as `z = 0`, take `q = unproject3d(point, lens,
  stage, 1)` and go along the ray from the lens `c` (its `x`, `y`, `z`, each default 0) through `q`:
  `t = c.z / (c.z - q.z)` gives the point `c + (q - c) * t`.
  `viewSize3d(lens, stage, depth).unitsPerPx` times a node's px size is its size in world units.
- **A fixed canvas under a scrolling page** (the browser, not `gerak`; headless checks show none of these):
  - Size the renderer, camera and `stage` from `document.documentElement.clientWidth` and `clientHeight` or the
    canvas's own client size, never `innerWidth`: `innerWidth` counts a classic scrollbar, so every frame is squeezed.
  - The page scrolls on the compositor at once and the canvas redraws a frame or two later. What lies under the canvas
    shows through on fast scrolls, so paint it in the canvas's colours; a `clip-path` or `visibility` switch written
    from script lags the same way, so give it slack rather than switching at the exact edge.
  - An element with a solid `background-color` over a fixed WebGL canvas can make Chromium stop drawing the canvas
    (occlusion culling); paint that colour as a `background-image` gradient instead.
  - A full-viewport layer with `mix-blend-mode` above a canvas makes the GPU blend every layer under it each frame and
    can tear frames; draw the effect into the canvas instead.

## Particles

Sparks, rain, confetti and trails are elements like any other, drawn on one canvas instead of one DOM node each.
Make one for each particle and remove it when it is done; a call costs work only for the element it changes and the
elements whose moves read others through `world.poseOf`, so a page spawning and removing a thousand a second keeps
its frames.

- `createCanvasWriter({ canvas, draw, size? })` from `gerak/dom` writes poses of any objects the app keeps (`{ hue }`, a
  class instance). `flush` draws only when a node was written or detached: it clears the canvas, then for each node
  in ascending `z` (ties in the order they were first written) translates to (`x`, `y`) in CSS px from the canvas's
  top left, rotates by `rotate` degrees clockwise, scales by `scale` × (`scaleX`, `scaleY`), sets `globalAlpha` to
  `opacity` clamped to `[0, 1]`, begins a new path and calls `draw(context, node, pose)` with the particle's centre
  at the origin. A particle at opacity 0 is not drawn; a missing or non-finite key counts as its identity.
  `detach(node, { keep: true })` keeps the particle's draw-order number; `dispose()` forgets every particle and removes
  the reader, leaving the canvas with its last drawing.
- Its reader follows a particle by its own string `name` field, keyed `name#n` (`n` counts first writes); its box
  is `size(node)` (0 × 0 without `size`) at its pose, in viewport CSS px.
- A particle has no layout: its rest pose is where it is, and other pose keys (`radius`, `hue`) reach `draw` as they
  are.
- The drawing scale is `canvas.width / canvas.clientWidth`: size the bitmap for the device pixel ratio and the drawing
  stays sharp. The CSS width is measured at the first draw and at `redraw()`, and a change of it draws again by itself.
  Setting the bitmap's size clears the canvas, so call `writer.redraw()` after.
- One engine runs DOM elements and particles with `routeWriters(isDomNode, createDomWriter(), canvasWriter)`; DOM
  writes do not redraw the canvas.
- **When a particle is the wrong tool:** a canvas scene with a camera is a custom `Writer`, not `createCanvasWriter`.
  Its `write` keeps each pose by name, and its `flush` draws the frame from all of them. Two cameras in one frame are
  two plain elements.

## Text

- `splitText(node, { by? })` from `gerak/dom` (`by`: `"letters"` default, or `"words"`) collapses whitespace runs,
  trims, keeps one visually hidden span of the text for assistive technology, and replaces the node's children with
  `aria-hidden="true"` spans separated by spaces (`"letters"` wraps each word in `display: inline-block; white-space: nowrap`
  holding one `display: inline-block` span per `Intl.Segmenter` grapheme). Returns the word or letter spans in reading
  order; a later call re-splits the original text.
- Offset letter or word runs with `stagger(i, count, { each, from? })` from `gerak/moves`, where `from` is `"start"`
  (default), `"end"`, `"center"` (both middle items at 0 for an even `count`), or a numeric index.

## Timeline

```js
import { createTimeline } from "gerak";
import { createDomWriter, createFrameClock, scrubber } from "gerak/dom";
import { easeTo } from "gerak/moves";

const timeline = createTimeline({
  clock: createFrameClock(),
  writer: createDomWriter(),
  ms: 3000,
  loop: true,
  build: (engine) => {
    const title = engine.element(node, { x: 0, opacity: 0 });
    title.run(easeTo, { to: { opacity: 1 }, ms: 400 }, { at: 200 });
  },
});
timeline.play();
const removeBar = scrubber(timeline);
```

- A build runs `build(engine)` on a fresh manual clock at `0`; every `at` in `build` is a scene time in ms. Calls on
  that engine after `build` returns are lost at the next build.
- `remove(..., { at })` in `build` takes the node out at scene time `at`; the timeline detaches with `{ keep: true }`,
  so seeking back before `at` puts the node back in its place showing the same frame. A live engine never keeps.
- Each build has an engine of its own, so `obeyReducedMotion` on the page's engine does not reach it: begin `build` with
  `engine.reduceMotion(reducedMotion())` on a page visitors get.
- `createTimeline` builds and shows `0`, paused. With `loop: true` the scene wraps at `ms` and rebuilds on wrap or
  backward seek.
- `timeline.play()` plays from `time` (at `ms` without `loop`, it first shows `0`).
- `timeline.pause()` stops advancing.
- `timeline.seek(time)` clamps to `[0, ms]` and shows it at once (`RangeError` for non-finite input).
- `timeline.onTime(fn)` listens to every shown time, `play` and `pause`; it returns its removal.
- `timeline.dispose()` stops playback, takes every kept node out for good and removes the timeline from the page's
  list; `play` and `seek` after it throw.
- `scrubber(timeline, { parent? })` from `gerak/dom` appends a fixed bottom bar with play/pause, a `0..ms` range input
  that pauses and seeks, and the time in ms; its returned function removes the bar and its listener.

## Same calls, same frames

A pose depends only on the calls and the times they were made, never on which frames were drawn: a page draws the
same motion at 60 Hz, 144 Hz or on a slow machine.

- `engine.onCall(fn)` calls `fn` with every call made on the engine (`kind` is `"element"`, `"run"`, `"set"`, `"join"` and
  so on, one for each call that changes something) and its clock time; it returns its removal. `record` is built on it.

- **Live input is the limit.** A page that sets a value from scroll or pointer events sets it when the browser
  delivers the event, which follows the frames it draws. At 60 and 30 fps the sets land at different times, so
  motion driven by them (and `engine.smooth` after them) can differ by a few px between frame rates. Motion driven
  by time is exact; `gerak replay` holds input-driven motion to the same frames only when its sets match.

- `createManualClock(start?)` from `gerak` returns a `ManualClock` starting at `start` (default 0): `to(ms)` and
  `step(ms)` move time and run scheduled ticks, `set(ms)` moves time without drawing, and `pending()` reports whether
  a tick is waiting.
- `createCollectingWriter(clock)` from `gerak` returns a `Writer` that records every `write` (`writes`), `detach`
  (`detached`, each entry recording `keep`) and `flush` (`flushes`) with `clock.now()`, plus `poseAt(node, time)` for
  the latest pose written at or before `time`.

## Debugging

- `engine.onCall(fn)` shows each call as the page makes it, with its clock time: what was asked for, and when.
- `element.runs()` shows what the engine holds for an element at the clock's now: each run's lane, move, `at` and
  whether it waits, runs, has ended or was stopped.
- `element.pose()` is where an element is now, in all its lanes together.
- In the motion check, a `probe` step reports the poses and the `runs` at that moment, with no browser.
- `npx gerak check . index.html script.json --real --diagnostics` reports the frame cost per span of the scroll.
  Motion that looks late on the page while `runs()` shows it running on time is late frames, not the motion. On a phone,
  `createFrameRecorder` names them (On a phone).

## Checking the motion

Put the motion in one module the page imports, and check it on numbers with no browser:
`npx gerak check motion.js script.json` (`.mjs` and `.ts` too). It plays the module on a manual clock in Node,
reads the poses the engine writes at exact frame times, prints JSON and exits 0 when `"clean": true`. A pose
depends only on the calls and their times, so nothing on a screen is read and no slow frame is misjudged.

```js
// motion.js: no document, window or Three.js; the page calls the inputs from its events
export default function motion({ engine, node }) {
  const scroll = engine.value(0);
  const jar = engine.element(node("jar"), { x: 0, y: 0 });
  jar.run((s) => ({ x: s / 100 }), {}, { time: scroll });
  return {
    scroll: (y) => scroll.set(y),
    add: (flavour, x, y) => {
      const cookie = engine.element(node("jar-cookie", { flavour }), { x, y });
      cookie.run(arc, { to: { x: 0, y: 0.24 }, ms: 620, height: -1.6 });
    },
  };
}
```

- The default export takes `{ engine, node }` and returns its inputs: functions the page calls from its
  events with plain numbers and strings. `node(name, props?)` is the node a pose is written to: in the page, the
  real one for that name (a DOM element, a Three.js object, a particle); in the check, a token. The second node of
  one name is reported as `name#2`, the third `name#3`. The type is `Motion` from `gerak`.
- The module reads the time with `engine.time().current` (the engine's clock: the page's, the check's, or a
  timeline's scene clock), as in `run(move, params, { at: engine.time().current + 200 })`. The check's scene throws
  on any other key, so a module that asks for `clock` fails the check as it would fail in the page.
- The module reads no browser global; reading one is an error in the report. It is imported again for each pass,
  so its top-level state starts fresh. A module it imports may be shared between passes, so keep no state in one.
- The script is `{ "bursts": [[step, ...], ...], "settle": 3000, "limits": {...}, "reduced": true }`. A step is
  `{ "call": input, "args": [...], "after": ms }`, which calls the input once;
  `{ "sweep": input, "from": n, "to": n, "ms": ms, "args": [...], "after": ms }`, which calls it every 1/60 s over
  `ms` with a number going evenly from `from` to `to`, then `args` (a scroll or a drag); or
  `{ "probe": label, "after": ms }`. `after` defaults to 0 and `args` to none. After each burst the check waits for
  every motion to rest, at most `settle` ms (default 3000).
- `{ "gesture": [step, ...], "after": ms }` is steps a visitor makes in one go, such as a throw: a call that picks up, a
  sweep that moves, a call that lets go. No pass waits inside it, so a throw keeps its speed in all of them, and its
  sweeps may start at 0 each time.
- It plays three passes. The slow pass waits for rest, at most `settle` ms, before each step after a burst's first;
  the overlapping pass takes each step `after` ms after the one before; the half-rate pass makes the overlapping
  pass's calls at their exact times and draws at 30 fps instead of 60. With `"reduced": true` a fourth makes those calls
  with reduced motion on. Passes run side by side where the computer has the cores for it.
- The report: `jumps`, steps in the slow or overlapping pass that jump (below), one line for each element and key
  group with the count, the largest and the time of the first; `settledOff`, elements whose pose at the end of a
  burst differs between the slow and the overlapping pass, or that are missing in one (an element still moving
  when `settle` runs out is not compared); `frameRate`, elements whose pose differs between 60 and 30 fps at a
  shared frame time (`Math.random()`, `performance.now()` or counting frames in a move); `errors`, from loading
  the module, an input that throws, an input the module does not return, or a `limits` name that matches no
  element; `reduced`, elements that change by themselves with reduced motion on, other than on `opacity` and in a run
  that asked to `"play"`; `stillMoving`, the elements moving when the last wait ran out, and `notes`, neither of which
  decides `clean`; `probes`, the overlapping pass's poses at each probe, by label and element name; and `runs`, keyed the
  same way, each element's `element.runs()` at that probe. `clean` is true when `jumps`, `settledOff`, `frameRate`,
  `errors` and `reduced` are empty.
- A sweep that starts at another number than the script last gave its input moves the input there in one frame. The check
  counts no jump in the 500 ms after it, and says so in `notes`. Turns that end whole turns apart are the same place.
- Keys are judged in groups: `x`, `y`, `z` and `depth` as one distance; `rotate`, `rotateX` and `rotateY` as the
  angle of the one rotation between two poses, the short way round; `scale`, `scaleX`, `scaleY` and `scaleZ` as
  one distance; every other key alone. A step of a group is a jump when it is over the group's limit and over 3
  times the element's steps just before and after it, the rule the browser check uses. The limit is
  `limits[name][group]` (`{ "jar-cookie": { "position": 0.3 } }`, by the name without its `#n`), used as given, or
  else 5% of the farthest the group gets from where it was first drawn in that stretch, and never less than 0.01
  for `opacity` and 0.005 for every other group, so a reported jump never reads 0. A step where the element's `opacity`
  is below 0.05 on either frame is no jump outside `opacity`, and the keys in `limits[name].steps`
  (`{ "card": { "steps": ["z"] } }`) change in whole steps and are never jumps. A `stepped` run's keys are checked on
  its own grid, so its steps are not jumps; a move that is fast on that grid (an `expoOut` or `backOut` over one or
  two drawings) is still a jump and takes `steps` or a limit like any other. A derived element is not judged across
  a frame where one of its inputs, transitively, takes a grid step or changes a `steps` key; a jump its own
  function adds where the inputs move smoothly is still reported.
- The check has no page, so it judges an element's numbers whether or not another layer covers it: a still that
  fades in over a short scroll span under an opaque video is a jump when a fast sweep crosses the span in one frame.
  A `limits` entry applies to every element of its name, so covered elements made with a name of their own
  (`node("coveredStill", { id })`, while the visible stills keep `node("still", { id })`) take
  `{ "coveredStill": { "opacity": 1 } }`: an opacity step of up to 1 is then no jump for them, the visible stills
  are still judged, and nothing depends on a scroll range. The limit holds whether or not the layer above is there,
  and the page check judges how far a node moves, not its opacity, so neither check sees the cover go.
- The check reads the module, not the page: the page shows this motion only when its events call these inputs
  with these numbers. `npx gerak check . index.html clicks.json --sheet sheet.png` with `frame` steps shows the
  page's looks and wiring.

## Checking a page

The motion is checked from its module (Checking the motion); the commands below play the page in Chromium for what
numbers cannot show, the looks and the wiring, and for a page whose motion is not in a module.

`npx gerak` drives Chromium through `playwright-core`. If `playwright-core` is missing, the error names any Chromium
builds in Playwright's cache so you can install the matching `playwright-core` version, or gives the install command.
Pass the folder and the page's path in it, `index.html` with no leading slash. Each command exits 0 when clean, and its
check is enough: write no other browser test.

- **A page:** `npx gerak check . index.html script.json` plays the script on virtual time at 60 fps and reads every
  followed node after each frame. A `cut` (from `element.cut()` or `value.set(n, { jump: true })`) splits that element's
  frames there so the step is not reported as a jump. Two passes play. The `overlapping` pass takes each step `after` ms after the one
  before. The `slow` pass plays only when a step that acts on the page has `after` above 0, and takes each step
  `settle` ms after the one before. Probes and frames come from the overlapping pass. Chromium launches on the GPU
  where one is present and falls back to SwiftShader; `renderer` in the report is what WebGL reports. `render` and
  `replay` always draw on SwiftShader. The page tools draw a 2D canvas in software too, so canvas work at load costs
  several times what it does in a browser.
- **0 followed means nothing was checked.** `followed.elements` and `followed.nodes` are the counts to read first.
- **The script:**

  ```json
  { "track": "[data-cookie]", "name": "data-cookie", "leaving": "data-leaving",
    "follow": ["octopus", "fish"], "holdMs": 300, "spans": ["#reef"],
    "bursts": [[["#add", 0], ["#add", 80], ["#add", 80]], [["#remove", 0], ["#add", 60]]], "settle": 2500 }
  ```

  - `track` selects DOM elements, followed by their bounding-box centres while they have a size and an opacity of
    0.05 or more. `name` is the attribute naming each one; elements with the same value are one. `track` and `name`
    come as a pair. A `track` element a DOM writer wrote is read through its reader. `leaving` is an attribute an
    element carries while it leaves; its jumps are info.
  - `follow` is a list of node names, read through every registered reader: a DOM node's `id`, an `Object3D`'s
    `name`, a particle's `name`. A name with several nodes is keyed `name#n`. Followed nodes jump and settle by the
    same rules as `track` elements. `three` is an alias of `follow`. A script names `track` with `name`, or a
    non-empty `follow`.
  - `bursts` is a list of bursts, each a list of steps, then `settle` ms (default 2500). A step is `[selector, ms]`
    (a click `ms` after the step before), `{ "click": selector, "after": ms }`, `{ "hover": selector, "after": ms }`,
    `{ "scroll": share, "axis": "y", "after": ms, "ms": ms }` (`axis` is `"y"` by default, or `"x"` for sideways scroll),
    `{ "drag": selector, "by": [dx, dy], "ms": ms, "after": ms }`, `{ "key": "ArrowRight", "after": ms }` (any key name of
    the DOM), `{ "probe": label, "after": ms }` or `{ "frame": label, "after": ms }`. `after` defaults to 0. A scroll step
    scrolls the page to `share` (0 to 1) of its range by the same distance every frame over `ms` (default 1000). With
    `of`, `scroll` is in the page's own unit: `{ "scroll": 1350, "of": 1660 }` (a timeline 1660 vh long) is the share
    1350 / 1660, with `scroll` from 0 to `of`. A drag presses the centre of `selector`, goes `by` px over `ms` (default 300) and lets go. `"hold"` is the ms it
    rests before it moves and `"rest"` before it lets go (both 0 by default): `hold` is how a finger picks up what may also
    scroll, and `rest` takes the speed out of the throw. `"pointer"` is `"mouse"` (default) or `"touch"`. A finger that
    scrolls the page scrolls it in real time, so scroll with a scroll step. A probe records the followed nodes at that
    moment; a frame is a viewport screenshot. Each clicked, hovered or dragged element must be inside the page when its
    step runs. A scrolled page is checked by scrolling it down and back:
    `[[{ "scroll": 1, "ms": 1500 }], [{ "scroll": 0, "ms": 1500 }]]`.
  - `jump` (default 40) is the px a node may move between frames, plus however far the page scrolled between them;
    a move is a jump when it is also over 3 times the node's moves just before and after it. `near` (default 8)
    is how far apart two settled places may be. `holdMs` (default 300) and `holdScroll` (default 0.05, a share of
    the scroll range) bound a hold over text. `spans` is a list of selectors, the spans of the frame cost
    (`--real --diagnostics`). `stall` (default 10000) is the ms a call into the page may take.
  - The tools freeze `performance.now()` between the frames they draw, so a page must never wait on it in a loop
    (`while (performance.now() < t) {}` never returns). A call into the page (a step, a frame batch, a read, a
    capture) that takes over `stall` ms, or a load during which the page answers nothing for `stall` ms (a page
    waiting on the network may load for up to 30 s), closes the tab and ends the command with an error naming the
    pass, the burst, the step and the time (`... in the overlapping pass, at burst 0, step 1 (click), time 250 ms`).
    `check` is not clean (the error is in `errors`), `replay` is not the same (the error is in `differences`), and
    `render` exits 1, naming the frame; `render` takes `--stall ms`. When a page's `ready()` promises time out, the
    error reports the configured timeout duration (default 15 s).
  - The page is 1280 by 800. `--sizes 1280x800,390x844` checks at each size and reports
    `{ "clean": ..., "sizes": { "1280x800": ... } }`, clean when every size is.
- **The report** is JSON. Exit 0 when `clean`.
  - `clean` is true when `errors`, `jumps`, `settledOff` and `findings` are empty.
  - `followed` is `{ elements, nodes, moved }`: the most `track` elements and `follow` nodes any frame matched, and
    how many followed keys moved.
  - `passes` lists the passes played: `slow`, `overlapping`, and `real` with `--real`.
  - `renderer` is the WebGL renderer, or `none` without WebGL.
  - `jumps` are jumps of staying nodes, worst first, at most 20. Each finding has `kind`, `pass`, `node`, `box`
    (top-left and size in viewport CSS px), `at` (ms), `scrollY` and `detail`.
  - `settledOff` lists the nodes whose settled place at the end of a burst differs by more than `near` between the
    slow and the overlapping pass. It is empty when only the overlapping pass plays.
  - `findings` are "drawn differs" and "held over text" findings, and with `--reduced` "travels", in the same shape.
  - `info` holds leaving jumps, the jumps of the `--real` session, and states too short to be findings.
  - `errors` hold page errors, probe and frame errors, each prefixed by its pass, and the coverage errors below.
  - `probes` is each probe's label with, per followed node, `x`, `y`, `width`, `height` (CSS px), `opacity`
    (multiplied by its ancestors' on the DOM) and `hidden`.
  - `sheet` is the path of the contact sheet. `--sheet sheet.png` writes every frame step into one PNG labelled by
    frame (with `--sizes`, labelled by size too).
  - `realErrors` are the page errors of the `--real` session.
  - `diagnostics` (with `--diagnostics`) holds, per pass, `frames` (the frames drawn), and on the real session
    `idleFrames` (the animation frames the page asked for in the last second of its final settle; 0 when nothing
    moves, so the page sleeps), `real.spans`, `real.boot` (startup boot metrics from navigation start through load
    completion, before burst 0) and `real.firstInput` (what the script's first input sets off).
- **Each failure and its fix:**
  - A `track` selector or a `follow` name matches no node in any frame: an error naming it, or `nothing followed`
    when none matches. Fix the selector or the name. A node the page adds later is no error; matching nothing at
    load is none.
  - No followed node moved: an error. A node moved when its box moved over 1 px both in the viewport and relative
    to the page, so a still fixed node and a still node in the flow have not moved. Fix the wiring that calls the
    motion.
  - A jump: a followed node moved over `jump` between two frames. The finding names the node, its box, the time
    and the scroll.
  - `settledOff`: the overlapping pass settles elsewhere than the slow one. State the final pose from the inputs
    alone, not from the order or timing of the calls.
  - Drawn differs: a followed node is drawn other than the pose its writer wrote, for two or more reads. A
    Three.js object with its own or an ancestor's `visible` false while in view; a DOM node whose computed opacity
    or transform is not the written one; `display: none` under a shown pose. Two owners write one pose. Let the
    engine write it, or stop the CSS or the page code writing it. When an animation on the node sets the property,
    the finding names it: a CSS transition by its property, a CSS animation by its name, a script's by its `id`.
    With none named, look for an `!important` rule or page code that writes the node's style.
  - Held over text: a shown followed node covers an element with visible text, for longer than `holdMs` or while
    the page scrolls more than `holdScroll` of its range. Text is an element with a non-blank text node of its own,
    shown at an opacity above 0.05 and not followed; its box is its text's range. Screen-reader-only text is not
    text: inside an element, or under an ancestor, at most 1 px wide or high that clips its overflow (`overflow`,
    `clip` or `clip-path`), such as `splitText`'s hidden copy. A node covers it when their boxes
    overlap by at least half of the smaller box's area and, at the overlap's centre, the element that draws the
    node is above the text. Move the motion's path or the text, or mark an intended overlap with
    `data-gerak-allow-overlap` on either element.
  - A state seen at one read only (a drawn-differs read, a hold within `holdMs` and `holdScroll`) is `info`, not a
    finding.
- **`--reduced`** opens the page as a visitor who asked for reduced motion. A followed node that moves while the script
  neither scrolls nor drags, and with no cut, is a "travels" finding: the engine was not told (`obeyReducedMotion`), or
  something other than the engine moves it. A drag or scroll step's own frames are the visitor's.
- **`--real`** adds one real-time session at the overlapping timing. Its jumps are `info`, its page
  errors, or the error that stopped it, `realErrors`; it plays after the virtual passes and never decides `clean`. One that
  stops half way keeps its frames from before, and the error names the burst.
- **`--diagnostics`** adds `diagnostics`. With `--real` it also reports the frame cost per span of the scroll, in
  `diagnostics.real.spans`: each tenth of the scroll range, or the element each `spans` selector names (the span
  its box holds at the viewport's middle). A span has `span`, `frames`, `medianMs`, `p95Ms` and `over33` (frames
  over 1/30 s). It also populates `diagnostics.real.boot` from navigation start through load completion before burst 0:
  `longTasks` (`count`, `maxMs`, `blockingMs` over 50 ms), `transfer` (`bytes`, `requests`, `byType`, `largest` up to
  5 heaviest resources), optional `lcp` (`ms`, `element`), and `nonComposited` (up to 20 active initial animations
  outside the compositor property set: `{ element, property, animation }`). `diagnostics.real.firstInput` has the same
  `longTasks` and `transfer` for what starts after the script's first click, hover, drag, key or scroll step, up to when
  that step's burst has settled and the page has had 500 ms with no long task and no load. `quiet` is false when that did
  not come within 10 s of the settle; the numbers are then a part. It is left out when the page goes to another address first. The real session waits for the
  quiet before its next burst, and the frames of that wait count in `real.spans`. Later steps of the same burst count too, so put the first
  input in a burst of its own. A `scroll` step moves the page and fires `scroll` only: a page that waits for a press or a
  key needs a click, drag or key step. What the page starts by itself between load and the first input is in neither
  report. Boot, first-input and frame-cost metrics depend on the machine, the renderer and its shader cache; they are
  info-only and never decide `clean`.
- **A check is not a reason to ship.** `clean` says the rules found nothing. Look at the sheet: `--sheet sheet.png`
  with `frame` steps.
- **A reel:** `npx gerak render . index.html --ms 3000 --fps 30 --size 640x360 --out frames --verify --sheet sheet.png`
  writes `frame-00000.png` and on, `ms * fps / 1000 + 1` frames, on virtual time, prints JSON and exits 0 when
  `"clean": true` (no page errors, and `--verify` confirms a second pass produces the same bytes). `--loop` compares
  poses across the seam under the jump rule when the page registers a looping timeline (`seam: "poses"`), and
  otherwise checks that at least two frames rendered and frame 0 matches the final frame byte for byte
  (`seam: "bytes"`). `--sheet` writes a
  labelled contact sheet of up to 9 sampled frames into one PNG. Defaults: 1000 ms, 30 fps, 1280x720, `frames`.
  `ffmpeg` reads `frames/frame-%05d.png` as an image sequence at `-framerate <fps>`, with an audio file as a second `-i`
  input.
- **WebGL:** `render` and `replay` draw WebGL (a Three.js canvas) in software (SwiftShader), with or without a GPU;
  `check` draws on the GPU when one is present.
- `npx gerak replay . index.html script.json` plays the script on virtual time at 60 and 30 fps and compares every
  shared frame within 0.5 px, or within `near` px (default 8) when the script has scroll, hover or drag steps, since the
  browser delivers those events with the frames it draws. It takes `--sizes` too.
- A custom writer makes its nodes followable with `registerReader` (3D, `registerReader`).
- `npx gerak docs <name>` prints the entry that defines `name` again, or a whole section, as `npx gerak docs "On a phone"`;
  `npx gerak docs` lists the names.
- `npx gerak skills` installs the agent skills into `.claude/skills` (`--dir` for another folder); `--check` exits 1
  when an installed one differs.

Virtual time covers `performance.now()` and animation frames, which is all gerak reads; timers, `Date.now()` and CSS
animations stay on real time.
