# Engine: the app moves its elements, gerak keeps the motion smooth

**Status:** Complete — slices 1–7 landed on branch `engine-plan` ([PR #1](https://github.com/chahyasantoso/gerak/pull/1)). Next work lives in [plan/gaps-plan.md](gaps-plan.md).

## Goal

An agent or a developer building a web page or a reel adds, changes and removes movements on its elements whenever
the app's own logic decides, and gets motion that never jumps, that combines, that can be timed, and that renders the
same frames every time. They learn four ideas (pose, move, element, engine) and write the rest as ordinary app code.

A movement can be a reusable move with parameters or one written on the spot. Its time comes from the clock or from
any number the app provides. Whenever a movement starts or changes, the element carries on from where it is and how
fast it is moving. Movements on one element combine, movements on different elements can be timed against each other,
and the same calls at the same times always give the same frames.

The code is a fresh repository holding one package, `gerak`, in four folders: `core` (the engine, with no DOM),
`moves` (a library of moves), `dom` (the browser clock and writer) and `tools` (render, replay, jump check).

## Repository

A new repository, `gerak`. This repository (`motion5`) stays as it is, as a reference, and is not migrated.

- The model replaces this repository's centre (scene, stage, contract, input log, store, player), so keeping both
  would give two owners for one question, and removing the old one is most of this repository.
- The new repository copies only what it needs, each piece with its tests: the spring and easing math, `seeded`,
  `mix`, `clamp`, and the jump-check approach from the jar measure.
- `AGENTS.md`'s rules carry over word for word. Its scans and baselines do not; a gate returns only when a defect
  it catches appears.

## The model

```ts
type Pose = Record<string, number>; // x, y, rotate, scale, opacity, or any custom number
interface Start { at: number; pose: Pose; speed: Pose } // when a run began, where, and how fast (units per second)
type Move<P> = (t: number, start: Start, params: P) => Pose | null; // pure; t is its own time; null when finished

interface Clock {
  now(): number; // ms
  schedule(tick: () => void): void; // call tick once, at the next frame
}
interface Writer<N> {
  write(node: N, pose: Pose): void; // put this pose on this element
  detach(node: N): void; // the element's exit is over; take it away
}

const engine = createEngine({ clock, writer });
const el = engine.element(node, restPose); // any element, any time
el.lane("hover", { mode: "replace", order: 2 }); // declare a lane; main is { mode: "replace", order: 0 }
el.lane("walk", { mode: "replace", order: 1, weight: w }); // weight is a number or an engine value, 0 to 1
el.lane("wobble", { mode: "add" }); // order defaults to after the lanes declared before it
el.release("hover", { ms: 200 }); // fade the lane's weight to 0, then empty it
const run = el.run(move, params, { lane?, at?, time? }); // start now, at a later time, or on a value
run.change(params); // a new start from the current pose and speed
run.stop(); // freeze where it is
el.remove(exitMove?, params?); // play an exit, then leave the engine and the screen
const v = engine.value(0); // any number the app provides
v.set(n); // a move with { time: v } reads v as its time
engine.onCall((call) => {}); // every call, stamped with its clock time
```

- **Pose** is an offset from where the page's own layout puts the element. CSS owns the look and the layout; the
  `dom` writer owns the element's inline `transform` and `opacity`, so a layout transform goes on a wrapper.
- **Move** is any function. Randomness is chosen by the app and passed in `params`, never drawn inside a move.
  The `moves` library's moves that end return their exact end pose for 1 ms and then `null`, so the rest the engine
  finds is that end pose; `springTo` and `kick` end once their motion is below a ten-thousandth of its size.
  `moves` also exports the easing curves, the spring math, `mix`, `clamp` and `seeded`.
- **Clock**: where time comes from and who asks for the next frame. `dom` gives the browser clock (`now` is
  `performance.now()`, `schedule` is `requestAnimationFrame`); `core` gives a manual clock (`schedule` only notes
  the request, and the caller moves `now` with `to(time)` or `step(ms)`, each running the ticks scheduled before it,
  or with `set(time)`, which runs none, as when a call lands between two frames).
  A call is stamped with `clock.now()` when it is made.
- **Writer**: how a pose reaches the screen. The `dom` writer turns `x`, `y` (px), `rotate` (deg), `scale`, `scaleX`
  and `scaleY` into one `transform`, translate first, then rotate, then the scales in that order; `opacity` into
  opacity; and any other number `n` into the CSS variable `--n`. `detach` removes the node. `core` gives a
  collecting writer that only stores each frame's poses, for tests and replay checks.
- **Lane**: a named layer on an element; each lane holds the runs that move it. A run goes in `main` unless it
  names another lane, and a lane named in `run` without being declared is an `add` lane. Same lane: a new run
  re-targets. Different lanes: they compose, so a wobble adds on top of the travel and neither cancels the other.
- **Composing lanes**: lanes compose from the lowest order up, starting from the element's rest pose.
  - A `replace` lane blends over what is below it, property by property, for the properties it currently writes:
    `below + (lane - below) * weight`. With weight 1 it takes over; the properties it does not write show through.
  - An `add` lane combines into what is below it by one table: `scale`, `scaleX`, `scaleY` and `opacity` multiply;
    every other number adds.
  - `release(lane, { ms })` fades the lane's weight to 0 over `ms` and then empties it, so what is below shows
    again with no jump. A run started in the lane during the fade turns the weight back up at the same rate, so a
    quick re-hover returns with no jump; a run started after the lane emptied starts it afresh.
- **Replace per property**: a new run takes over, in its lane, only the properties it returns; older runs in that
  lane keep moving the rest. The engine learns a move's properties by calling it once at `t = 0`. A cookie still
  arcing in keeps dropping in `y` while a new spring shifts its `x`. Takeover is for good: once a later run has
  returned a property, no older run in that lane shows it again, and a run with every property taken over is
  dropped, so its `change` and `stop` do nothing.
- **Start times**: a run starts at `at`, or now when `at` is absent or earlier than now. Before a run starts, `change`
  replaces its params and `stop` cancels it; once started, `change` begins a new start from the run's own pose and
  speed, and `stop` freezes it. A property the run wrote that its changed move no longer returns stays where it was
  at the change. Re-declaring a lane changes its mode and order from that call on and keeps its weight unless given.
- **Start from current, per lane**: before a run takes over, the engine reads its lane's own pose at the run's start
  and 1 ms earlier, for the properties it takes over, and gives the move that pose and the speed between them. It
  never reads the element's combined pose, which would count other lanes twice. A move never reports its own speed.
  A property no run in the lane has written yet starts from what is below the lane for a `replace` lane (so a hover
  takes over from where the element is), and from 0, or 1 where the table multiplies, for an `add` lane.
- **Rest**: when a run returns `null`, its last pose stays as its lane's rest pose until the lane is released, so nothing moves back.
  A move that returns `null` at a time returns `null` at every later time. For a run on the clock, the last pose is
  the move's pose at the last whole ms of its own time at which it returned one, found by the engine, so it does not
  depend on which frame saw the `null`. For a run on a value, the run ends at the `set` whose number makes the move
  return `null`, and rests at the pose for the number before it.
- **Values over time**: the engine keeps each value's numbers with the times they were set, so a pose at a time
  reads the number the value had then, whether or not a frame fell between two `set` calls.
- **Frame**: on each tick the engine computes every moving element's pose, hands it to the writer, and schedules the
  next tick only while something moves or a value-driven run is active; otherwise the loop sleeps. A run moves
  until its move returns `null`, so a move that holds a pose forever keeps the loop awake. `run`, `change` and `set`
  schedule a tick again. Every call is emitted to `onCall`, even one on a removed element, which does nothing.
  `element` writes the rest pose at once, so a new element never shows at its layout place for a frame.
- **Tools**: `check` plays a click script in Chromium slow and then overlapping, and reports followed elements
  that jump between frames or settle elsewhere than the slow run; `replay` plays it on virtual time at 60 and 30 fps
  and compares every shared frame; `render` draws a page on virtual time into one PNG per frame.

## Invariants

Each has one owner and a test that fails before the change.

| # | Invariant | Owner | Test |
| --- | --- | --- | --- |
| E1 | An element's pose at a time depends only on the calls made and their times, never on which frames were drawn. | `core` engine | the same calls stepped at 60 Hz, at 144 Hz and at random gaps give equal poses at the same times |
| E2 | A run started or changed mid-motion keeps the pose and the speed continuous at the switch. | `core` engine | three spring runs 80 ms apart, and a `change` mid-ease: no pose step above 0.5 px between 1 ms samples, and speed steps only by what the new move sets |
| E3 | Lanes compose by order: `replace` lanes blend over what is below by weight, `add` lanes combine by the one table. | `core` compose | a `wobble` lane adds to `main`'s `x`; a fade lane multiplies `opacity`; a `walk` lane at weight 0.3 gives 30% of the way from `main`'s pose to its own |
| E10 | A `replace` lane takes over from where the element is and, released, hands back with no jump. | `core` compose | a hover lane's first run starts at the pose below it; `release(hover, { ms: 200 })` shows no step above 0.5 px between 1 ms samples, and ends showing `main` exactly; a hover run started during the fade brings the lane back with no such step |
| E9 | A new run takes over only the properties it returns, and starts from its own lane's pose and speed. | `core` engine | an `x`-only spring started mid-arc leaves the arc's `y` unchanged; a `main` re-target during a wobble shows no step of the wobble's size |
| E4 | A run with a later `at` starts exactly then. | `core` engine | six runs staggered by 80 ms each start at their time to the ms |
| E5 | A run on a value follows the value's `set` calls. | `core` value | a move on `engine.value` reads the set numbers in order; a `set` wakes a sleeping loop |
| E6 | A finished run leaves its last pose; a removed element plays its exit and then leaves the engine and the writer. | `core` engine | after `null` the pose stays; after an exit the writer is told to detach the node once |
| E7 | Replaying recorded calls on a fresh engine with a manual clock gives the same frames. | `tools` replay | record a scripted session, replay it, compare every frame |
| E8 | The DOM writer writes transform, opacity and CSS variables, and the loop schedules no tick while nothing moves. | `dom` | a browser test: poses reach the node; no frame is requested while idle |
| E11 | `core` and `moves` know no browser and no tooling: they compile without DOM types and import nothing from `dom` or `tools`. | the repository | `core` and `moves` have their own `tsconfig` without the `"dom"` lib; a repo test reads their imports |

## Decisions

1. **No scene.** A choreographed piece (an intro, a reel) is a function the app calls, which makes runs at set times.
   A named `scene` helper may come later in `moves` if pieces need one.
2. **The engine owns which calls happened when.** It emits each call with its time. Keeping calls and replaying
   them belong to `tools`; a live page that never records holds no history.
3. **A reel is an app on a manual clock.** Rendering steps the clock forward and writes frames; it needs no
   recording.
4. **Recordings stay in the process.** A call holds the move function itself. A file format waits until a user needs
   one.
5. **Timing between moves uses times the app computes** (`at`). The engine has no end callbacks in this plan.
6. **Source is TypeScript, shipped as JavaScript with types.** A user writes plain JS in a `<script type="module">`
   with no build or typecheck; types help editors only.
7. **One engine per page by default.** Several are allowed; engines that must stay in step share one clock. An
   element belongs to one engine.
8. **Docs: one page read whole** (`engine.md`: the model, the four ideas, the rules above), whose moves section is
   generated from `moves`' source. The user's `AGENTS.md` names it as the only document and names the one check
   that is enough for each kind of page, so an agent reads once and writes no browser test of its own.
9. **One package, four folders.** `gerak` exports `gerak` (the engine), `gerak/moves` and `gerak/dom`, and its bin
   runs the tools (`npx gerak render | replay | check`). Playwright is an optional peer dependency, so a page that
   only imports the engine never installs it. A part becomes its own package only when it brings a dependency the
   rest must not carry, such as `three` for a three.js writer.
10. **Docs ship in the package**: `docs/engine.md` (its moves section written by `npm run reference`; a test fails
    when it is stale) and `docs/AGENTS.user.md`, the `AGENTS.md` a user's project gets. The jar and the reel
    live in `examples/`, checked by `npm run examples`, which plays in real time and so stays out of `npm run check`.

## Not in this plan

3D, rigs, physics, React bindings, the compositor hand-off to browser animations, scroll timelines, and any port of
this repository's pieces. Each returns only with its own plan, when a brief needs it.

## Measure

- **Jar**: the brief, the test hooks, the defect script and the three-way set-up from `agent-cost-jar-measure`.
  The arms are this engine and plain HTML and JS; one run per arm, a second only on the owner's go.
- **Reel**: a short timed piece rendered to frames, engine against plain, to prove decision 3.
- The bar: the engine arm costs no more tokens than plain on each brief and has no more defects. Every count goes in
  the pull request.

## Slices

One pull request for the plan. Each slice gets its own cold review.

| Slice | Scope | Done when | State |
| --- | --- | --- | --- |
| 1 | The repository: the one package with its four folders and exports, build, `AGENTS.md`, the check script; tests first for E1–E11 | each test fails for its reason; E11 green | done |
| 2 | `core`: engine, element, run, change, stop, remove, lanes (modes, order, weight, release) with per-property takeover, value, `at`, `onCall`, manual clock, collecting writer | E1–E6, E9 and E10 green | done |
| 3 | `moves`: `springTo`, `easeTo`, `throwOut`, `kick`, `arc`, the easing curves, with the copied math | each move's unit tests green | done |
| 4 | `dom`: frame clock, writer, sleep | E8 green in Chromium | done |
| 5 | `tools`: replay, render frames, jump check from a click script | E7 green; the jar page from slice 6 checks clean | done |
| 6 | Docs (`engine.md`, the `moves` reference, the `AGENTS.md` a user's project gets) and the jar and reel written by hand | both run and check clean | done |
| 7 | The measure | counts recorded; every gate green | done |
