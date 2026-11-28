# gerak

gerak moves the elements of a web page or a reel. Your app decides when things move; gerak keeps every motion
continuous when it starts, changes or stops, combines motions on one element, times them against each other, and
draws the same frames for the same calls every time. Read this page whole; the moves are listed in
[moves.md](moves.md).

## Load it

```js
import { createEngine } from "gerak";
import { createDomWriter, createFrameClock } from "gerak/dom";
import { springTo, easeTo, arc, kick, throwOut, ease, seeded } from "gerak/moves";

const clock = createFrameClock();
const engine = createEngine({ clock, writer: createDomWriter() });
```

The package is JavaScript with types. It runs in a `<script type="module">` under any dev server that resolves
bare imports (Vite does), with no build step. Make one engine per page.

## Four ideas

**Pose.** A pose is numbers by name: `{ x: 40, y: -10, rotate: 15, scale: 1.2, opacity: 0.5 }`. It is an offset
from where the page's own layout puts the element, so CSS keeps the look and the layout. The DOM writer turns
`x` and `y` (px), `rotate` (degrees, clockwise), `scale`, `scaleX` and `scaleY` into one `transform`, written in
that order: translate, then rotate, then the scales. `opacity` becomes opacity. Any other number `n` becomes the CSS
variable `--n` on the element, for your CSS to use (`filter: blur(calc(var(--blur) * 1px))`).

- The writer sets the inline `transform`, `opacity` and `--n` properties the pose carries, and clears those it set
  when a pose stops carrying them. Do not set `transform` or `opacity` yourself on an element the engine moves, and
  give it no CSS `transition` on them; put a layout transform (`translate(-50%, -50%)`) on a wrapper element.
- An element turns and scales around its CSS `transform-origin`; set it in CSS (`transform-origin: 0 50%` turns a
  bar around its left end).

**Move.** A move is a function `(t, start, params) => pose | null`:

- `t` is the run's own time in ms since it started (or, for a run on a value, the value's number).
- `start` is `{ at, pose, speed }`: when the run started, the pose it starts from, and the speed there in units per
  second, for the properties it moves.
- `params` is whatever the app passed to `run`.
- It returns the pose for the properties it moves, or `null` once it is finished. Once it returns `null` it must
  return `null` for every later `t`.
- The properties it moves are the keys it returns at `t = 0`, and it returns the same keys at every `t`.
  `start.pose` and `start.speed` hold those properties; read them to start from where the element is.
- A move that never returns `null` keeps the engine drawing every frame until the run is stopped, taken over or
  its lane released.
- It is pure: the same arguments give the same pose. Randomness comes in through `params`, drawn by the app with
  `seeded(seed)` from `gerak/moves`, never `Math.random()` inside a move.

The moves in `gerak/moves` cover travel (`springTo`, `easeTo`, `arc`), knocks (`kick`) and exits (`throwOut`). A move
of your own is an ordinary function:

```js
const sway = (t, start, { amp }) => ({ rotate: amp * Math.sin(t / 200) }); // for an add lane; never ends
const nudge = (t, start, { by, ms }) =>
  t > ms ? null : { x: start.pose.x + by * Math.min(1, t / ms) }; // from where it is; rests at + by
```

**Element.** `engine.element(node, rest)` hands a DOM node to the engine with its rest pose, which it writes at
once. The element is then moved by runs:

```js
const card = engine.element(node, { x: 0, y: 0, opacity: 1 });
const run = card.run(springTo, { to: { x: 120 } });   // start now
run.change({ to: { x: 60 } });                         // re-aim it from where it is
run.stop();                                            // freeze it where it is
card.remove(throwOut, { vx: 200, vy: -500, ms: 600 }); // play an exit, then take the node out of the page
```

`remove()` with no exit takes the node out at the next frame. Taking it out is `node.remove()`; its attributes are
left as they were. After `remove`, calls on the element do nothing. Hand each node to the engine once.

**Engine.** It holds the elements, draws a frame whenever something moves, and sleeps when nothing does. `run`,
`change`, `release`, `remove` and a value's `set` wake it.

## Starting, changing and stopping

Every run starts from where the element is and how fast it is moving, so nothing jumps:

- A new run on the same properties takes over from the old one at the pose and speed it had then. Three clicks
  80 ms apart that each start a `springTo` give one continuous path.
- A run takes over only the properties it returns. A cookie still dropping in `y` keeps dropping while a new
  spring moves its `x`. Once a newer run has taken a property, the older run never shows it again.
- `run.change(params)` starts the same run again from its current pose and speed with new params. A property the
  changed move no longer returns stays where it was.
- `run.stop()` freezes the run's properties where they are.
- When a move returns `null`, its last pose stays: the pose at the last whole ms at which it returned one. The
  moves in `gerak/moves` land on their exact end pose for that ms, so a finished `springTo` sits exactly on `to`.

Which moves carry the starting speed: `springTo`, `kick`, `arc` (leaving) and `throwOut` carry it; `easeTo` starts
from the pose but sets its own speed by its curve.

## Lanes: motions that combine

Each element has lanes. A run goes in lane `main` unless it names another. Runs in one lane re-target each other;
runs in different lanes combine.

```js
card.lane("hover", { mode: "replace", order: 2 });
card.lane("wobble", { mode: "add" });
card.run(springTo, { to: { x: 200 } });                                  // main: travel
card.run(sway, { amp: 4 }, { lane: "wobble" });                          // adds on top
card.run(springTo, { to: { scale: 1.1, y: -6 } }, { lane: "hover" });   // pointer enter
card.release("hover", { ms: 200 });                                      // pointer leave
```

- Lanes compose from the lowest `order` up, starting from the rest pose. `main` is `{ mode: "replace", order: 0 }`.
  A lane declared without an `order` goes above the lanes declared before it. A lane named in `run` that was never
  declared is an `add` lane.
- A `replace` lane blends over what is below it, property by property, for the properties it writes:
  `below + (lane - below) * weight`. At weight 1 it takes over; what it does not write shows through.
- An `add` lane combines into what is below: `scale`, `scaleX`, `scaleY` and `opacity` multiply; every other number
  adds. A wobble in an `add` lane never cancels the travel in `main`.
- `weight` is a number from 0 to 1 or an engine value (below). Declaring a lane again changes its mode and order
  from then on and keeps its weight unless you give one.
- A run in a lane starts from that lane's own pose and speed, never the element's combined pose. A property nothing
  in the lane has written yet starts from what is below a `replace` lane (a hover starts where the element is) and
  from 0, or 1 for the multiplied ones, in an `add` lane.
- `release(lane, { ms })` fades the lane's weight to 0 over `ms`, then empties the lane, so what is below shows again
  with no jump. A run started in the lane during the fade turns the weight back up at the same rate, so a quick
  re-hover returns smoothly. After the lane empties, the next run starts it afresh.

## Timing

Time is the clock's: `clock.now()` is `performance.now()` in ms. `run(move, params, { at })` starts the run at that
clock time; an `at` earlier than now starts now. Times between motions are times the app computes; the engine has no
end callbacks.

```js
const now = clock.now();
cards.forEach((card, i) => card.run(arc, { to: slot(i), ms: 500, height: 40 }, { at: now + i * 80 }));
```

Before a run starts, `change` replaces its params and `stop` cancels it. A choreographed piece is a function that
makes runs at set times.

## Values

`engine.value(n)` is a number the app provides: a scroll position, a slider, a drag. `value.set(n)` changes it and
`value.current` reads it.

- `run(move, params, { time: value })` drives the move by the value's number instead of the clock: `t` is the
  number. The run ends at the `set` whose number makes the move return `null`, and rests at the pose for the number
  before it. While a run on a value is active, the engine draws every frame.
- A lane's `weight` can be a value, for a blend the app controls.

## Same calls, same frames

An element's pose at a time depends only on the calls made and the times they were made at, never on which frames
were drawn. A page that only calls gerak from its own events and timers therefore draws the same motion at 60 Hz,
at 144 Hz and on a slow machine, and `gerak replay` can check it.

- `engine.onCall((call) => ...)` sees every call, stamped with its clock time.
- A reel is an ordinary gerak page on `createFrameClock()`: `gerak render` takes over the page's time and draws it
  frame by frame. In code without a browser, `createManualClock()` from `gerak` is the clock: `clock.to(ms)` and
  `clock.step(ms)` move time and draw the frame that was asked for, and `clock.set(ms)` moves it without one.

## Checking a page

The `gerak` command drives Chromium through `playwright-core` (install it as a dev dependency). Each command takes
the folder to serve (its own Vite when it has one), the page's path in it, and for `check` and `replay` a click
script:

```json
{
  "track": "[data-cookie]",
  "name": "data-cookie",
  "leaving": "data-leaving",
  "bursts": [[["#add", 0], ["#add", 80], ["#add", 80]], [["#remove", 0]]],
  "settle": 2500,
  "jump": 40,
  "near": 8
}
```

- `track` selects the elements to follow and `name` is the attribute that names each one; `leaving` marks an element
  on its way out. Each burst is a list of `[selector to click, ms after the previous click]`, followed by `settle` ms
  (default 2500). `jump` defaults to 40 px and `near` to 8 px.
- The page opens at 1280 by 800 and every clicked element must lie inside it. A followed element is seen by the
  centre of its bounding box, and only while it has a size and an opacity of 0.05 or more, itself and its parents.
- `npx gerak check <folder> <page> <script.json>` plays the clicks twice: slowly, with every click after a wait above
  0 spaced by `settle`, and then overlapping, as written. It fails when a followed element without the `leaving`
  attribute moves more than `jump` px between two frames (more on a frame later than 1/60 s, in proportion), on a
  page error, when an element settles more than `near` px from where the slow run put it, or when no element was
  followed at all. It prints `{ clean, slow, overlapping }`; each session has `frames`, `followed` (the most
  elements a frame showed), `pageErrors`, `jumps`, `jumpsStaying` (the ones that fail), `worst` (the biggest jumps)
  and `settledOff` (what settled elsewhere, by burst).
- `npx gerak replay <folder> <page> <script.json>` plays the clicks on virtual time twice at 60 fps and once at 30 fps
  and fails when a followed element differs between the two 60 fps runs at all, or by more than 0.5 px from the
  30 fps run at a shared frame. It prints `{ same, frames, differences }`.
- `npx gerak render <folder> <page> --ms 3000 --fps 30 --size 640x360 --out frames` writes
  `frame-00000.png` and on, `ms * fps / 1000 + 1` frames from 0 ms, on virtual time; the defaults are 1000 ms,
  30 fps, 1280x720 and `frames`. It prints how many frames it rendered.
- Virtual time covers `performance.now()` and animation frames, which is all gerak reads. Timers, `Date.now()` and
  CSS transitions or animations still run on real time, so a page that times its motion with them is not repeatable.

Each exits 0 when clean.
