# Kite: what a drawn film and its scroll page taught gerak

## Goal

An agent building a 2D canvas film or a scroll-driven picture book with `gerak` uses these pieces when it would
otherwise write them itself:

- a stepped layer
- a camera carried smoothly through several stops
- crossings on its own scroll value
- a deliberate jump
- a looping reel's seam
- a character's arm

`gerak check` then sees all of them as poses.

Every item comes from the kite reel and its page (`C:\Data\dev\kite-reel`, `findings.md` 1–13). Each was written
there by hand in 4 to 15 lines, or worked around, with no change to `gerak`. The backlog entries are D9 and D45–D55 in
`deferred-plan.md`, which keeps each case and its evidence. The owner decided on 2026-12-06 to build all of them now,
whether or not their triggers are met, and to add D3 (sideways scroll), which galleries and carousels need.

## Decisions

- **Order.** Five batches, one pull request each, in the order below.
  - Docs first, because they cost nothing and change no behaviour.
  - The rig last, because it builds on the derived node.
  - Each batch is merged before the next one starts.
- **One owner per question.**
  - Crossings get one owner, `engine.cross`. `scrollValue`'s `cross` becomes a call to it and stops owning a loop of
    its own.
  - A deliberate jump gets one marker. The check reads that marker and nothing else.
- **The reel is the acceptance test.** After each code batch, the kite reel's own code is replaced by the new piece
  in a scratch copy of the reel (never committed there), and:
  - `npx gerak check` is still clean;
  - a frame of the reel is byte-identical to what it was before;
  - D52 and D54 only: the scratch copy's `tools/site-check.json` loses its `steps` entry for `y`.

  Only a check like this shows that the piece fits the need it came from.
- **API shapes below are the decisions.** If a test shows that a shape cannot keep an invariant, the session changes
  the shape in this plan first, then builds it.

### Batch K1: docs and skills (D46, D47 doc, D48, D50 doc, D51, D55, finding 11)

- `engine.md` gets these:
  - **Particles.** "When a particle is the wrong tool": a canvas scene with a camera is a custom `Writer`. Its `write`
    keeps each pose by name; its `flush` draws the frame from all of them. Two cameras in one frame are two plain
    elements. (D46)
  - **Moves, `keyframes`.** Each stop's ease starts from rest. Two fades on one element whose spans overlap take one
    run per property. (D47)
  - **Checking a page.** Both of these:
    - the page tools draw a 2D canvas in software, so canvas work at load costs several times what it does in a
      browser (D51);
    - the missing-`playwright-core` message names the version of the browser that is installed, not the latest one.
      That one is code: a test reads the message.
- **The `gerak` skill's scroll reference** gets these:
  - **Lenis.** A row saying that a smooth scroll like Lenis, on a page whose layers are fixed, is `engine.smooth` on
    the scroll value. Its damping is critical at 2·√stiffness, and 90/19 rests in about 0.7 s. (D55)
  - **Scroll plus plays-by-itself.** The pattern as lanes (finding 11):
    - the scroll's pose is a `scrub` run in `main`;
    - what plays by itself is clock runs in `replace` lanes above it;
    - passing a point back releases that lane.
- **The `gerak-check` skill** gets the reel recipe: one `call` and one `settle` past the film's length, with no
  `probe` steps. (D48)
- D50's doc line comes with the code in K4.

### Batch K2: moves (D47, D45)

- **`keyframes` with `smooth: true`.**
  - Each key runs on a monotone cubic through its stops: C1, with no overshoot between two stops.
  - Each key's first knot is the run's start pose at `t` 0, and the curve starts from rest there.
  - It ends at rest at the last stop. `smooth: { end: "moving" }` instead leaves the last stop at the last span's
    slope, for a hand-off or a cut; the next run takes that speed as `start.speed`. `smooth: true` is
    `{ end: "rest" }`.
  - A stop that leaves a key out leaves that key's curve with no knot there. Two stops at one `at` that write the
    same key are an error with `smooth`.
  - With `smooth`, a stop's `ease` is an error, not ignored.
  - The kite reel's `curveEase` (`src/motion.js`, 15 lines) is the reference algorithm, with `end: "moving"`. Copy
    it with its tests; never import it.
- **`stepped(move, { fps })` in `gerak/moves`.**
  - It asks the inner move at `start.at + t` rounded down to a grid of `fps` counted from time 0. So every stepped
    layer at one `fps` steps on the same frames.
  - The returned move carries its grid in a way the motion check can read from the run.
    - `src/moves/stepped.ts` owns the grid: `gridOf(move)` gives a stepped move's `fps`, or `undefined`.
    - The motion check listens to `engine.onCall`. A `run` call's `bound` gives its move, so the check learns the
      element, the grid and the run's start. The keys it writes are those of its pose at `t` 0.
  - The check allows a step of a key that a stepped run writes, at a grid time, within that run's own size of step.
    - From the run's start, those keys leave the element's per-frame steps, as `limits[name].steps` keys do.
    - They get two step lists of their own, each under `jumpsIn`: the steps at grid frames, compared with each
      other (`frameLength` 60/`fps`), and the steps at every other frame, compared with each other.
  - A jump of the same element off the grid, or of a key the stepped run does not write, is still a jump.
  - This replaces `limits[name].steps` for a stepped layer's steps. A move that is fast on its own grid (over one or two
    drawings) is still a jump and takes `steps` or a limit, like any deliberate snap.

### Batch K3: values and scroll (D52, D53 + D54, D3)

- **`engine.cross(signal, at, listener)`.** It returns an unsubscribe.
  - **On a `Value`,** it fires inside `set`, after the value has changed.
  - **On a smoothed signal,** it fires in the tick in which the sampled value passes `at`. It is built on
    `engine.watch`.
  - **Order.** One `set` or tick that passes several points fires them in the order they are passed: ascending when
    the value rises, descending when it falls. Points at the same `at` fire in the order they were added.
  - **Exceptions.** A listener that throws does not stop the others; the error is reported as `watch` reports one.
  - **`scrollValue(...).cross`** calls `engine.cross` on its value. Its behaviour is unchanged except for the order,
    which was a bug.
- **A deliberate jump, one marker for both.**
  - `value.set(v, { jump: true })`: every follower made with `engine.smooth` lands on `v` at once, at speed 0. Every
    run that reads the value or a follower moves in that tick.
  - `element.cut()`: the element's next pose is a cut, not a jump.
  - The engine records each marked tick, per element. The motion check and the browser check skip jumps at a marked
    tick, for marked elements only.
    - A jump marks the elements whose runs read the value or one of its followers; `cut()` marks its own element.
    - The record goes through the writer, the one path both checks already read: `Writer` gets an optional
      `cut(node)`, which the engine calls in the marked tick before that node's write. `composeWriters` and
      `routeWriters` pass it on.
    - The engine keeps the marked elements until its next tick, calls `cut` for each one that tick writes, then
      clears the set.
    - The collecting writer keeps each cut with its clock time; the motion check reads them there. The DOM, Three.js
      and canvas writers count a node's cuts in its `ReaderEntry` (`cuts`); the browser check reads the count with
      each frame.
    - In either check, a cut splits the element's unbroken run of frames at that step, as a frame where it is not
      seen does. The step is no jump, and the stretch after it gets its own allowance.
  - In `value.ts`, a set's history entry carries `jump`. A value's speed counts only sets at or after its latest
    jump. A follower's segment at a jump lands at once: offset 0, speed 0.
  - The `set` call carries `jump` and a new `cut` call names the element, so `record` and `replay` keep both.
  - The jump marks only the users of the value and of its followers. An element that reads them through
    `world.poseOf` is not marked, so a jump it makes is reported.
  - A run started on a value set with `jump` begins from rest.
  - An unmarked jump in the same tick, on another element, is still reported.
- **Sideways scroll (D3, owner 2026-12-06: galleries and carousels are common).**
  - `scrollValue(engine, { axis: "x" })` reads horizontal scroll of the page, a container or a section, the way it
    reads vertical scroll. The default stays `"y"`.
  - `pass`, `pin` and `cross` work the same way on either axis.
  - `gerak check` gets a sideways scroll step, so a sideways page can be swept like a vertical one.
  - `"x"` is `"y"` with every vertical measure swapped for its horizontal one: `scrollX`, `innerWidth`,
    `scrollLeft`, `scrollWidth`, `clientWidth`, and a section's left edge and width.
  - The check's scroll step takes `axis: "x"` and then scrolls the page's `scrollingElement` sideways. Each frame
    reads `scrollX` as it reads `scrollY`, and a step's jump allowance adds the sideways scroll as it adds the
    vertical one.

### Batch K4: a looping reel's seam (D50)

- With a `createTimeline({ loop: true })` page, `render --loop` compares poses across the seam:
  - the last frame before `ms` against frame 0, for every element, under the jump rule (`jumpsIn`);
  - reported per element and key, as `check` reports a jump.
- With a timeline that does not loop, the byte check stays as it is.
- `engine.md` (Checking a page, a reel) says what `--loop` compares in each case.
- **How render learns the poses.**
  - `createTimeline` adds itself to a global list, `__gerakTimelines`, as `{ ms, loop, poses() }`. `core/reader.ts`
    owns the key, as it owns `READERS`.
  - `poses()` gives the pose the current build last wrote for each node. A node is keyed `label#n`: the label is its
    string `id`, else its string `name`, else `node`; `n` counts same labels in first-write order.
- **The seam.**
  - `L` is the last frame index whose time is below `ms`. Render reads the poses at frames `L-2`, `L-1`, `L`, `0`, `1`
    and `2`; it needs at least 6 frames below `ms`.
  - For each looping timeline and each key present in all six reads, it builds five steps per key group with the
    motion check's `groupsInPoses` and `buildMotionJumpSteps`, and runs `jumpsIn`. The seam is step 2.
  - A seam jump is a finding, `"<key> <group> jumps at the loop seam, <size> (frame L to frame 0)"`, in
    `differences`. `looped` is true when there is none.
  - The report says which comparison ran: `seam: "poses" | "bytes"`. With a looping timeline, the byte check does
    not run.
- **A seam under a cover is a cut.** A reel may close its loop by swapping elements: the kite reel's last frames show
  frame 0's picture through the window camera, while `cam`, `kite` and the titles jump unseen behind it.
  - The build marks those elements with `cut()` at scene time 0.
  - The timeline's build writer forwards `cut` to the page's writer, as it forwards `write` and `detach`, so a cut
    inside a timeline reaches the readers.
  - The timeline entry gets `cuts(): string[]`: the labels the current build cut at scene time 0. The seam step is
    skipped for those keys at frame 0.

### Batch K5: derived nodes and a rig (D49, D9)

- **`engine.derive(node, [a, b, ...], (pa, pb, ...) => pose)`.** This is in core and returns an `Element`.
  - It makes an element whose pose is computed from its inputs' poses in the same tick. Its rest is the function of
    its inputs' poses when it is made.
  - Its function returns the same keys every time, as a move must.
  - It is an element with one run in `main` that never ends: a move that reads each input through
    `world.poseOf(input, start.at + t)`. So it is written, checked and replayed like any element, with no new path.
  - Other runs on a derived element go in their own lanes; a replace lane takes only the keys it writes.
  - A derived element answers only for what its function adds; its inputs are checked themselves.
    - Core owns the derive move and exports `derivedInputs(move, params)` to the tools: the input ids of a derive
      run, or `undefined`. It is not a public export.
    - An exempt step of an element is a grid step of a stepped run on it or a change of one of its `limits.steps`
      keys. A derived element takes the exempt frames of its inputs, transitively.
    - The engine owns cuts: cutting an element, by `cut()` or a value's jump, cuts every element derived from it,
      transitively, in the same frame. The writer, the motion check and the loop seam see that cut; the Call stream
      keeps the one `cut`.
    - The check drops the derived element's steps into those frames and judges its other steps as one list, as a
      stepped key's off-grid steps are, so a step keeps its neighbours across a dropped one. A jump its function adds
      (an elbow that flips) where its inputs moved smoothly is still reported.
  - An input from another engine throws when the element is made. Its inputs exist before it, so derived elements
    alone cannot form a cycle; a cycle through another run (an input that follows the derived element) throws the
    engine's existing "follows itself through a loop" error. Remove a derived element before its inputs.
- **`gerak/rig`.** An add-on entry point, like `gerak/three`. It costs nothing unless it is imported. It is also in
  `gerak/browser`.
  - **Shape.** `rig(engine, driver, { joints, ik? }, nodeOf)` returns each joint's `Element`, by name.
  - **Joints.** Each joint is `{ name, parent?, length, rest }`. A parent comes before its children. A joint with
    no parent starts at the driver's `x`, `y`. A duplicate name, an unknown or later parent, or a length that is
    not finite and at least 0 throws.
  - **Driving keys.** The driver is one element. Its `x` and `y` place the chain's start, and its `rotate` turns
    the chain. A key named after a joint adds that many degrees to the joint's `rest`.
  - **Angles.** Angles are in degrees, measured from +x toward +y, as CSS `rotate` turns on screen. A joint's
    absolute angle is its parent's, plus its `rest`, plus its key.
  - **Joint poses.** Each joint is `engine.derive` of the driver and its parent joint. Its pose is
    `{ x, y, rotate }`: the joint's end point and its absolute angle. So the hand is a node, and `check` sees it.
  - **IK.** `ik: { upper, lower, target, bend: "cw" | "ccw" }` solves two chained joints toward `target`, which
    is a point `{ x, y }` or an `Element` (its `x`, `y`).
    - The law of cosines solves it from scratch each frame, so the rig seeks and replays.
    - `bend` picks the side the lower joint turns.
    - A target out of reach, too far or too near, leaves both joints straight toward it.
    - The driver keys of those two joints are not read. A target element is an input of both joints.
  - **2D only.** It is for the kite reel's girl (hip, lean, shoulder, elbow, hand). The reef octopus is an N-bone
    3D FABRIK chain, a shape a two-bone 2D rig does not have, so 3D is left to a later plan, and `engine.md` says so.
- **Acceptance on the reel.** In the scratch copy, the girl's string hand is a rig joint, and the string is one
  derived element of the hand and the kite. The poses match the reel's within 1e-9, and `check` is clean. With
  that, `findings.md` 5 and 6 close.

## Invariants

| # | Invariant | Owner | Test |
| --- | --- | --- | --- |
| E74 | Every `gerak docs` name and every link added by K1 resolves. The `playwright-core` message names the installed browser's version. | `docs/`, `skills/`, `tools` (bin) | `skills.test.ts`, `launch.test.ts` |
| E75 | `keyframes` with `smooth: true` is C1 at every inner stop of each key. It never leaves the range of the two stops either side of a span. It is at rest at its start, and at its last stop unless `end: "moving"`, which leaves at the last span's slope. With `smooth`, a stop with `ease` throws. | `moves` (keyframes) | `keyframes.test.ts` |
| E76 | `stepped` returns the inner move's pose at the grid time at or below `start.at + t`. Two stepped runs at one `fps` step on the same ticks. The motion check reports no jump for a grid step of a key a stepped run writes, and still reports an off-grid jump of the same element, and a jump of another key. | `moves` (stepped), `tools` (motion) | `stepped.test.ts`, `motion.test.ts` |
| E77 | `engine.cross` fires once per pass, in the direction passed. One set or tick that passes several points fires them in the order passed. A smoothed signal's crossing fires in the tick its sampled value passes. `scrollValue`'s `cross` goes through it. | `core` (cross) | `cross.test.ts`, `scroll-browser.test.ts` |
| E78 | After `set(v, { jump: true })`, every smoothed follower reads `v` at speed 0 in that tick. `cut()` and `jump` mark that tick for the elements they move. Neither check reports a marked jump, and both still report an unmarked jump in the same tick. | `core` (value, element), `tools` (jumps) | `smooth.test.ts`, `motion.test.ts`, `check-browser.test.ts` |
| E79 | `scrollValue` with `axis: "x"` gives the same value, `pass`, `pin` and crossings for a sideways page, container or section as `"y"` gives for the same layout turned upright. A `check` sideways scroll step sweeps it clean. | `dom` (scroll), `tools` (page) | `scroll-browser.test.ts`, `scroll-steps-browser.test.ts` |
| E80 | `render --loop` on a looping timeline compares poses across the seam under `jumpsIn`, and fails on a seam jump it is given. On a timeline that does not loop, it keeps the byte check. | `tools` (render) | `render-browser.test.ts` |
| E81 | A derived element's pose in a tick is its function of its inputs' poses in that same tick. A cycle through another run throws. Seek and replay give the same derived poses. Cutting an element, by `cut()` or a value's jump, cuts every element derived from it, transitively, in the same tick. The motion check does not judge a derived element across its inputs' exempt steps, and judges its other steps as one list. | `core` (derive), `tools` (motion) | `derive.test.ts`, `motion.test.ts` |
| E82 | A rig's joints solve from rest each frame. The same driving poses give the same joints, whatever the order of seeks. A reachable IK target is met within 1e-6 of a length unit. An unreachable one leaves the chain straight toward it. | `rig` | `rig.test.ts` |

## Status

- [x] K1: docs and skills (D46, D47 doc, D48, D51, D55, finding 11); E74.
- [x] K2: `keyframes` `smooth`, `stepped` and the check reading its grid (D47, D45); E75, E76.
- [x] K3: `engine.cross`; `jump` and `cut`; sideways `scrollValue` (D52, D53, D54, D3); E77, E78, E79.
- [x] K4: `render --loop` on a looping timeline (D50); E80.
- [x] K5: `engine.derive` and `gerak/rig` (D49, D9); E81, E82.
- [x] Each code batch passes on a scratch copy of the kite reel, as Decisions says.
