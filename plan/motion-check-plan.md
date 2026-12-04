# Motion check: checking a page's motion from numbers, with no browser

## Goal

An agent building an interactive page with `gerak` uses this check to learn, in about a second, whether its motion
jumps, ends in the wrong place when inputs overlap, depends on the frame rate, or never rests. It then fixes what the
check names and looks at the page only for how it looks.

The browser `check` answers the same questions by reading the screen in two real-time sessions. In the cookie
re-run it took 2–4 minutes a run, and it raised false jumps that cost both `gerak` arms most of their extra spend.
Every number those sessions read already exists exactly inside the engine. A pose depends only on the calls and their
times (`engine.md`, Same calls, same frames), so the motion can be played on a manual clock in Node and read with no
screen, no timing noise and no projection.

## Decisions

### The seam: a motion module

The page's motion lives in a module with no DOM and no Three.js. Its default export takes the engine and returns the
page's inputs as functions:

```js
// motion.js
import { springTo, arc } from "gerak/moves";

export default function motion({ engine, clock, node }) {
  const scroll = engine.value(0);
  const jar = engine.element(node("jar"), { x: 0 });
  // ...
  return {
    scroll: (y) => scroll.set(y),
    add: (flavour, from) => { /* engine.element(node("jar-cookie", { flavour }), from) ... */ },
  };
}
```

- **`node(name, props?)`** gives the module a node to move. The page's version returns or makes the real node: a DOM
  element, or a Three.js object it adds to the scene. The check's version returns a token named `name`; a name made
  more than once is reported as `name#2`, `name#3` and on, in the order the nodes were made.
- **`clock`** is the clock the engine runs on: the frame clock on the page, a manual clock in the check. The module
  reads time only from it, so `at` times work in both places.
- **Inputs carry numbers the page measured.** The page reads the scroll, the pointer and layout (the point under a
  button), and passes them as arguments. The module never reads them itself.
- **The page imports the module** and only wires events to its inputs and the writers to the engine. Wiring and looks
  are not checked from numbers; `render` or `check --sheet` shows them.
- `gerak` exports the types `Motion`, `MotionScene` and `MotionInputs`, so the page and the check share one
  contract.

### The script

The same burst structure as the browser `check`, with steps that call inputs instead of clicking:

```json
{
  "bursts": [
    [
      { "call": "pointer", "args": [1, 0] },
      { "sweep": "scroll", "from": 0, "to": 4320, "ms": 3000 },
      { "call": "add", "args": [0, { "x": 3.2, "y": 0.9, "z": 0 }], "after": 50 },
      { "probe": "filled", "after": 900 }
    ]
  ],
  "settle": 3000
}
```

- **`call`** runs one input once, `after` ms after the step before (default 0).
- **`sweep`** runs one input every frame for `ms`, its first argument moving evenly from `from` to `to` and the other
  `args` passed after it. A sweep is how a scroll or a drag reaches the module.
- **`probe`** records every element's pose at that moment, under its label.
- **`settle`** is the longest a pass waits for the motion to rest (default 3000 ms).
- **`limits`** (optional) sets, by element name, a group's `jump` (`{ "jar-cookie": { "position": 0.3 } }`) or
  `steps`, the keys that change in whole steps and are never jumps (`{ "card": { "steps": ["z"] } }`). A name in
  `limits` or a `probe`'s label that matches nothing in a pass is a finding, so a typo cannot silence the check.

### What the check plays

Each pass calls the module's default export again on a fresh engine, a manual clock and a collecting writer. It runs
the script and draws a frame every 1/60 s. The module file is imported fresh for each pass, so state kept at its top
level cannot carry over.

- **Slow pass.** Before each step after the first, it waits until no pose changes (up to `settle`). This is the
  reference.
- **Overlapping pass.** Steps follow each other at their own `after`, so new motion starts while old motion runs.
- **Half-rate pass.** The overlapping pass again with a frame every 1/30 s.

### What it reports

`gerak check motion.js script.json` prints JSON and exits 0 when `clean`. Each finding is one line, grouped by element
and kind ("jar-cookie#3 position jumps 2 times, the largest 0.84, the first at 4120 ms, overlapping pass"), so the
report stays short however long the script is:

- **`jumps`**: steps in either pass that the jump rule below calls jumps, with element, key group, size in the keys'
  own units, and time. An element hidden on either frame of a step (`opacity` below 0.05) does not jump, except in
  its `opacity`.
- **`settledOff`**: an element whose pose after the overlapping pass differs from the slow pass beyond `near`
  (default 1e-6 of the value, at least 1e-6).
- **`frameRate`**: poses of the half-rate pass that differ from the overlapping pass at the same times beyond `near`.
  This is what catches a module that counts frames, reads `performance.now()` or calls `Math.random()`.
- **`errors`**: an input or a move that threw, and a module that reads `document`, `window` or another browser global,
  named as such.
- **`stillMoving`**: elements whose pose still changes when a pass ends. It is reported but does not decide `clean`,
  since a pointer-driven sway may never rest.
- **`probes`**: each element's pose by probe label, in the pose's own units.

`clean` is: no errors, no jumps, nothing settled off, nothing different at half rate.

### One definition of a jump

A step is a jump when it is over the allowance, and over 3 times the element's neighbouring steps both in size and in
size per 1/60 s. An element's first and last steps are compared with their one neighbour. This is the rule the
browser `check` uses (E49) and the measure's scorer uses. It moves out of `page.ts` into one function that both checks
call. Only the allowance differs:

- **Browser check:** `jump` px per 1/60 s, plus the scroll between the frames.
- **Motion check:** steps are measured in key groups, each in its own units:
  - **position** (`x`, `y`, `z`, `depth`): the distance between the two points;
  - **turn** (`rotate`, `rotateX`, `rotateY`): the angle of the one rotation between the two frames' turns in
    `EULER_ORDER_3D`, so 179° to -179° is a 2° step;
  - **scale** (`scale`, `scaleX`, `scaleY`, `scaleZ`), and every other key alone.

  The allowance is the group's `jump` from `limits` when given, otherwise 5% of how far the group travels in that
  pass, so a snap is found in px and in world units alike.

From motion5's `gerak review` (`packages/tools/src/scene/review.ts`), with its tests:
- the turn between two Euler sets as one angle: `quaternionFromEuler3d` from `packages/core/src/geometry/rotation3d.ts`
  (with its cases in `packages/core/test/rotation3d.test.ts`) and `turnBetween`, with the turn cases of
  `packages/tools/test/scene-review.test.ts`;
- a hidden target never jumping;
- per-target limits and declared steps;
- findings grouped as one line with a count, the largest and the first time;
- a limit naming a target that never appears reported as a finding.

Its absolute limits (150 units, 150°, ratio 1.5) are not copied: the shared rule above replaces them.

### The CLI

`gerak check <motion.js|.mjs|.ts> <script.json>` is the motion check. `gerak check <folder> <page> <script.json>`
stays the browser check. The number and kind of arguments decide which one runs.

## Invariants

| # | Invariant | Owner | Test |
| --- | --- | --- | --- |
| E50 | One function decides whether a step is a jump: over its allowance, and over 3 times its neighbouring steps in size and in size per 1/60 s, with first and last steps compared with their one neighbour. The browser `check` and the motion check both call it. | `tools` (`jumps.ts`) | `jumps.test.ts` cases run through both callers' step builders |
| E51 | A pass plays the module on a manual clock with a collecting writer, a frame every 1/60 s (1/30 s at half rate), with the module imported fresh. A probe equals the collecting writer's pose at that time, and `node` tokens are named `name`, `name#2`, … in the order they were made. | `tools` (`motion.ts`) | `motion.test.ts`: a module whose poses are known in closed form |
| E52 | The slow pass waits for every pose to stop changing before each step, up to `settle`. An element whose final overlapping pose differs from its slow pose beyond `near` is `settledOff`. | `tools` (`motion.ts`) | A module whose add takes the slot its click order gives, clean; one that takes a slot when its flight lands, settled off |
| E53 | Poses that differ between the half-rate and overlapping passes at shared times make `frameRate` findings. A module that reads `Math.random()`, `performance.now()` or counts its frames is reported; one that only reads `clock` and its inputs is not. | `tools` (`motion.ts`) | Three broken modules, one per cause, and the clean one |
| E54 | A module that reads a browser global, or an input that throws, is an `error` naming the global or the input. The check never hangs: each pass ends by `settle` after its last step. | `tools` (`motion.ts`) | A module touching `document`, an input that throws, a module that never rests |
| E55 | `gerak check` with a module file and a script runs the motion check, prints the report, and exits 0 when clean and 1 otherwise. The three-argument form still runs the browser check. | `tools` (`bin.ts`) | `motion-cli.test.ts` spawning the bin, with a `timeout` |
| E56 | A turn step is the angle of the one rotation between two frames' `rotate`, `rotateX` and `rotateY` in `EULER_ORDER_3D`, the short way round. An element hidden on either frame of a step makes no jump outside `opacity`. A key in its name's `steps` makes none. | `tools` (`motion.ts`) | Copied motion5 turn tests (wrap, 3D sets that are one turn written two ways), a hidden snap, a declared step |

## What makes it right

The check is right when it agrees with what a person watching the page would call broken, costs an agent less than
checking by hand, and cannot be gamed by timing. Each point below is how that is shown, not assumed.

1. **It answers from the engine's own numbers.** The poses are the ones the engine writes, at exact frame times, so
   there is no screen to read, no projection to undo and no slow frame to misjudge. E51's closed-form module shows
   the numbers are exact.
2. **It finds what the scorer finds, and nothing it does not.** A reference cookie motion module, written from the
   brief, is clean. Each fault the cookie scorer's tests break a page with has a broken module that the check
   reports, through the finding that names that fault:

   | Broken module | Finding |
   | --- | --- |
   | An add that snaps into its slot | `jumps` |
   | An unsmoothed pointer tilt | `jumps` |
   | Crumbs from `Math.random()` | `frameRate` |
   | A roll that restarts from 0 on a new selection | `jumps` |
   | A removed cookie that vanishes instead of fading | `jumps` (opacity) |
   | Burst clicks that end a cookie in the wrong slot | `settledOff` |

   Each test fails without the rule that finds it, and the reference module passes every rule.
3. **One definition of a jump.** E50 makes the browser check and the motion check call one function, and the rule
   is the scorer's. An agent never sees two verdicts on one motion.
4. **Same calls, same frames, checked rather than trusted.** The half-rate pass turns the engine's promise into a
   finding when a module breaks it (E53).
5. **It is fast enough to run after every edit.** The reference cookie module's full script runs in under 2 s
   (`motion-cli.test.ts`, bounded at 10 s so it cannot flake).
6. **It is faithful to the page only if the page uses the module.** That cannot be proved from numbers: the page
   imports the module and wires events to it, and a `--sheet` frame shows the wiring works. The docs say so plainly.
7. **It pays for itself.** It is right only when an agent using it costs less than plain and scores at least as well.
   No re-run is planned to measure that (owner, 2026-12-04).

## Out of scope

- Checking looks, layout, contrast or wiring from numbers. `render` and `check --sheet` show them.
- Assertions in the script. The agent compares `probes` with the brief itself.
- Retiring the browser `check`. It is decided by the measure, in the commit that removes it with its tests.

## Docs

- `engine.md` gets a "Checking the motion" section: the module seam, the script, the report and the jump rule. The
  browser check's section points to it for motion and keeps `--sheet` for looks.
- `AGENTS.user.md` tells an agent to put the motion in a module, check it with `gerak check motion.js script.json`,
  and look at the page with `--sheet`.

## Status

- [x] E50: the jump rule in `jumps.ts`, called by the browser check and the motion check.
- [x] E51–E54, E56: `motion.ts` with its tests and the fixture modules; the reference cookie module
  (`test/tools/motion/cookie-motion.mjs`) is clean and each broken variant is found by its finding.
- [x] E55: the CLI form (the reference cookie script runs in about 0.4 s), and the docs.
- [x] The cookie re-run: dropped (owner, 2026-12-04).
- [x] Whether the browser `check` keeps its real-time sessions: decided without it, in `check-plan.md` (no real-time
  session in the gate).
