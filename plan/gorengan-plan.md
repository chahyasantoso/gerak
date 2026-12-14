# Gorengan: what a scroll site with taps taught gerak

## Goal

An agent building a scroll page with tapped controls writes a motion module, a page and their check scripts with
`gerak`, and gets a clean `gerak check` without working around `gerak`'s own faults.

The gorengan site (`C:\Data\dev\gerak-gorengan`, `docs/gerak-feedback.md`) needed these workarounds:

- A `kick` on a key missing from the rest pose takes that key to 0: the Pesan pill's `scale` collapsed, so the rest
  pose names `scale: 1`.
- A second `kick` in an `add` lane, started while the first still rings, settles off neutral, so the kick names `rest`.
- A visually hidden live region counts as text held over, so it was moved off screen.
- Opacity steps too small to see are reported as jumps ("the largest 0"), so the motion script names `limits`.
- The page gave the module no `clock` and the check gave it one, so the module crashed only in the browser.
- Every scroll step of the page check was a share worked out by hand from the page's vh timeline.
- `npx gerak` did not run from the sibling project, and `gerak docs` found no method.

The agent also added a debug line and a separate Node test to learn why a run seemed to start late, which meets D19's
trigger. The backlog entries are D19 and D56–D59, D61–D64 in `deferred-plan.md`. D60 (a layer covered by another)
is a limit.

## Decisions

- **Order.** Four batches on one branch, in the order below, one commit series each, and one pull request at the
  end. Each batch passes `npm run check` before the next starts.
  - The engine faults come first, because the site's motion is wrong without them.
  - The run listing comes last, because nothing else depends on it.
- **The site is the acceptance test.** After each code batch, a scratch copy of `C:\Data\dev\gerak-gorengan\site`
  (never committed there) drops that batch's workaround. Then `npx gerak check` on `motion.js` with
  `check/motion.json`, and on the page with `check/page.json`, is still clean.
  - G1: the pill's rest pose loses `scale: 1`, and its kick loses `rest: { scale: 1 }`.
  - G2: the live region goes back to a 1 px box with `clip-path: inset(50%)`, and `motion.json` loses its opacity
    `limits`.
  - G3: `page.js` passes `{ engine, node }`, `motion.js` reads `engine.time().current`, `page.json` writes its scroll
    steps with `of`, and the `node_modules/gerak` junction is replaced by `npm install C:/Data/dev/gerak`.
- **API shapes below are the decisions.** If a test shows that a shape cannot keep an invariant, the session changes
  the shape in this plan first, then builds it.

### Batch G1: a move's start (D56, D57)

- **The engine owns where a returned key starts.** When a run's segment starts, its `start.pose` carries every key
  the move returns. A key that neither the run's lane, a lane below it, nor the rest pose holds starts at
  `identity(name)` (1 for the scales and `opacity`, 0 otherwise), with speed 0.
  - Today the start leaves such a key out, and each move picks its own fallback: `kick` and `oscillate` take 0,
    while `springTo` and `follow` take the target. So a `scale` either collapses or snaps.
  - The owner is the engine's start (`learnMove` in `src/core/element.ts`). Custom moves get the same start.
- **Every move in `gerak/moves` reads a missing key as `identity(name)`.** A move called with a start built by hand
  then gives the answer the engine would. `keyframes` and `easeTo` already do (`E44`).
- **`Start` carries the lane's mode.** `Start` gets `mode: LaneMode`, which is required. The engine fills it in. A
  start built by hand, in a test or in the motion check's probe call, names its mode.
- **`kick`'s default `rest` follows the lane.** An exhaustive `switch` on `start.mode` decides it:
  - `"add"`: each key's `identity(name)`;
  - `"replace"`: where the key began, as today.

  `rest` overrides both. In an `add` lane, a kick on a kick that still rings comes back to neutral.
- **Docs.**
  - The `kick` entry in `engine.md` states the default per mode.
  - The custom-move paragraph says that `start` carries every key the move returns, and the lane's `mode`.

### Batch G2: check findings (D58, D59)

- **Visually hidden text is not text.** The page check's text read skips text inside an element, or under an
  ancestor, that both:
  - has a border box at most 1 px wide or high;
  - clips what overflows it (`overflow` other than `visible`, `clip` other than `auto`, or any `clip-path`).

  This is the screen-reader-only pattern, `splitText`'s own hidden copy among them. The owner is the `texts` read in
  `src/tools/page.ts`.
- **A jump has a floor in the motion check.** When the script gives no `limits` entry for the element,
  `buildMotionJumpSteps` allows the larger of these two:
  - 5% of the span, as today;
  - the key group's floor: 0.01 for `opacity`, and 0.005 for every other group, half the report's last digit, so a
    reported jump never reads 0.

  A `limits` entry is used as given. The page check keeps its px `limit`.

### Batch G3: the module's scene, scroll steps, docs lookup, install (D61–D64)

- **A motion module's scene is `{ engine, node }`.** `MotionScene` loses `clock`.
  - A module reads the time with `engine.time().current`, which reads the engine's own clock. This works the same in
    a page, in the motion check, and in a timeline's `build`.
  - The check hands the module a scene that throws when any other key is read, and the error names
    `engine.time().current`. A module that destructures `clock` then fails the check at once, as an error, instead
    of crashing in the browser.
  - Migration: `clock.now()` becomes `engine.time().current`. A module that scheduled frames on the clock watches
    `engine.time()` instead.
  - The defect fixtures `frame-counter-bug.mjs` and `slot-landing.mjs` count ticks with
    `engine.watch(engine.time(), …)`, and the check still finds each one with the same assertions.
    `cookie-motion.mjs` reads `engine.time().current`.
  - `engine.md` (Checking the motion), the `gerak` skill and its references show the new scene.
- **A scroll step takes the page's own unit.**
  - `{ "scroll": 1350, "of": 1660 }` scrolls to 1350/1660 of the scroll range, with the frames of the share step
    `{ "scroll": 0.8133 }`.
  - `of` must be finite and above 0, and the scroll must be from 0 to `of`. Otherwise the parse throws and names
    both.
  - `parseStep` in `src/tools/commands.ts` converts it, and nothing past the parse sees `of`.
  - Without `of`, the step is a share, as today.
- **`gerak docs` finds methods.**
  - An entry may be named `owner.method` (`engine.cross`, `element.cut`, `scroll.cross`). The entry is either a list
    item or a paragraph that opens with the call in backticks.
  - `gerak docs <name>` prints every entry whose full name is `name` or whose method part is `name`. `gerak docs`
    with no name lists the full names.
  - `engine.md` gets an entry for every method on an engine, an element, a run, a value and a timeline, `lane` among
    them.
- **Installing from a folder.**
  - `docs/AGENTS.user.md` and the opening of `engine.md` say: build `gerak` (`npm run build`), then run
    `npm install <path to gerak>` in the project. npm links the folder, so `npx gerak` and the `gerak/*` imports
    resolve.
  - Before this is written, it is verified on a scratch project: `npx gerak check` runs, and a module that imports
    `gerak/moves` loads.

### Batch G4: what runs (D19)

- **`element.runs()`** returns the runs the element holds at the engine's now, oldest first, each as
  `{ lane, move, at, state }`.
  - `move` is the move function's name, or `"anonymous"` when it has none.
  - `state` is one of:
    - `"waiting"`: before `at`;
    - `"running"`;
    - `"ended"`: the move returned `null`;
    - `"stopped"`.
  - Reading it changes nothing: the same calls give the same frames with or without it.
  - It is not a callback. There are still no end callbacks.
- **The motion check's report** gets `runs`, keyed like `probes`: at each probe, each element's `element.runs()`.
- **Docs.** `engine.md` gets a Debugging paragraph that names three tools:
  - `engine.onCall(fn)`, for calls as they are made;
  - `element.runs()`, for what the engine holds;
  - `check --real --diagnostics`, for frames the browser delivers late.

### Not built

- **The bin resolving `gerak` for a project that has not installed it.** Installing from the folder covers this.
- **`engine.now()` or `engine.clock`.** `engine.time().current` already reads the clock.
- **Run start and end events.** `element.runs()` answers the question without callbacks.
- **A layer covered by another layer (D60).** The motion check has no page; `deferred-plan.md` keeps it as a limit.

## Invariants

| # | Invariant | Owner | Test |
| --- | --- | --- | --- |
| E87 | A run's start carries every key its move returns. A key nothing has written starts at its identity, with speed 0. A `kick`, `oscillate`, `springTo` or `follow` on `scale`, on an element whose rest pose has no `scale`, starts at 1. Every move in `gerak/moves` reads a key missing from a start built by hand as its identity. | `core` (start), `moves` | `start.test.ts`, `moves.test.ts` |
| E88 | `start.mode` is the run's lane mode. With no `rest`, `kick` settles at each key's identity in an `add` lane, and where the key began in a `replace` lane. Two kicks 120 ms apart on `scale` in an `add` lane settle at 1, and the motion check reports no `settledOff`. | `core` (start), `moves` (kick) | `moves.test.ts`, `motion.test.ts` |
| E89 | Text inside an element at most 1 px wide or high that clips its overflow (by `overflow`, `clip` or `clip-path`) is never held over, `splitText`'s hidden copy included. Visible text under the same node still is. | `tools` (page text read) | `check-overlap-browser.test.ts` |
| E90 | In the motion check with no `limits` entry, a step under its key group's floor (0.01 for `opacity`, 0.005 for every other group) is never a jump. A step over the floor is judged as before. A `limits` entry is used as given. | `tools` (motion) | `motion.test.ts` |
| E91 | The motion check gives a module only `engine` and `node`. Reading any other key of the scene throws an error that names `engine.time().current`, and the report lists it in `errors`. `engine.time().current` is the engine's clock time in a page, in the check, and in a timeline's `build`. The frame-paced fixtures are still found. | `core` (motion), `tools` (motion) | `motion.test.ts`, `timeline.test.ts` |
| E92 | `{ "scroll": n, "of": total }` parses to the same step as `{ "scroll": n / total }`. When `of` is not above 0, or `n` is outside 0 to `of`, the parse throws and names both. | `tools` (commands) | `script.test.ts` |
| E93 | Every function on an engine, an element, a run, a value and a timeline has at least one defining entry in `engine.md`. `gerak docs <name>` prints every entry whose full name or method part is `name`. When there is none, it exits 1 with the closest names. | `docs/engine.md`, `tools` (docs) | `docs.test.ts` |
| E94 | `element.runs()` lists each held run's lane, move name, `at` and state at the engine's now. The same calls give the same frames whether or not it is read. A motion-check probe lists each element's runs. | `core` (element), `tools` (motion) | `runs.test.ts`, `motion.test.ts` |

## Status

- [x] G1: a move's start carries every returned key and its lane mode; `kick`'s default `rest` per mode (D56, D57);
      E87, E88.
- [x] G2: visually hidden text and the motion check's jump floor (D58, D59); E89, E90.
- [x] G3: the `{ engine, node }` scene, `of` on scroll steps, method entries in `gerak docs`, installing from a
      folder (D61–D64); E91, E92, E93.
- [x] G4: `element.runs()` and the Debugging paragraph (D19); E94.
- [x] Each code batch passes on a scratch copy of the gorengan site, as Decisions says.
