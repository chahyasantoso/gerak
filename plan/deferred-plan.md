# Deferred: what the gaps plan left out, and when each is built

## Goal

An agent or developer deciding what `gerak` builds next uses this plan to see everything the gaps plan deferred or
scoped out, why, where a user reads about it today, and what would make it worth building. Each item has a decision
and a status; an item is built only after it moves into a plan of its own (or a batch of `gaps-plan.md`) with its
invariant, single owner and test.

## How to read it

- **Decision.** *Build next*: the next batch. *Built*: done on `main`. *On a brief*: built when a brief needs it,
  with the trigger named. *Limit*: stays as it is and is documented as a fact. *Out*: not built unless a brief
  proves it, and the case against is recorded. *Measure first*: built only when a measure shows the cost. *Fact*: no
  code; `engine.md` states it. *Reproduce first*: a fix waits for a test that shows the fault. *Proposed*: not yet
  confirmed by the owner.
- **Status** is a checklist: `[x]` is done on `main`, `[ ]` is not.
- **Documented** says where a user of `gerak` reads about the item today; "plan only" means a user is not told.

## Summary

Built items keep their row; git and the pull request hold their spec. Build-next items live in their batch plan.

| # | Item | Documented | Decision |
| --- | --- | --- | --- |
| D1 | 3D transforms on DOM elements (`rotateX`, `rotateY`, `depth`, `perspective`) | `engine.md` (Pose) | Built ([PR #11](https://github.com/chahyasantoso/gerak/pull/11), `E43`) |
| D2 | Physics between elements (Gap 8) | `engine.md` (Moves) | On a brief |
| D3 | Horizontal scroll in `scrollValue` | `engine.md` ("vertical only") | On a brief |
| D4 | `remove` at a scene time in a timeline | `engine.md` (Timeline) | On a brief |
| D5 | `place` and `relayout` under a scaled or rotated ancestor | `engine.md` (Ancestor limit) | Limit |
| D6 | `lensOf` with a view offset or film offset | `engine.md` (3D) | Limit |
| D7 | A writer that throws; frame-rate parity for a run that throws | `engine.md` (Elements and runs) | Limit |
| D8 | A value run that starts at the set that ends it rests at its start pose | `engine.md` (Values) | Limit |
| D9 | Rigs and IK | `engine.md` (Moves) | Out |
| D10 | Compositor hand-off (`ScrollTimeline`) | `engine.md` (Scroll) | Out |
| D11 | Built-in MP4 and audio export | `engine.md` (`ffmpeg` command) | Out |
| D12 | Ticks compose every live element, settled ones too | nowhere | Measure first |
| D13 | A removed element's entry waits in the start-time queue | nowhere | Measure first |
| D14 | `createTimeline` and `replay` sit in `core` and `tools`, not a player layer | nowhere | Out |
| D15 | `gerak check` cannot follow Three.js objects | `engine.md` (3D, Checking a page) | Built ([PR #15](https://github.com/chahyasantoso/gerak/pull/15), `E46`) |
| D16 | Agents hand-write 3D and input plumbing that gerak exports | `engine.md` (3D, Elements and runs, `arc`, every export's entry; `gerak docs`) | Built ([PR #17](https://github.com/chahyasantoso/gerak/pull/17), `E48`) |
| D17 | `gerak check` may report a jump when a sticky element unpins | plan only | Not reproduced |
| D18 | No tool reads poses or takes frames after script steps (motion5's `probe`, `frames`) | `engine.md` (Checking a page) | Built ([PR #15](https://github.com/chahyasantoso/gerak/pull/15), `E47`) |
| D19 | No tool lists an element's running moves (motion5's `read`) | plan only | Measure first |
| D20 | No tool measures dropped frames on the real clock (motion5's `fps`) | `engine.md` (Checking a page) | Built ([PR #24](https://github.com/chahyasantoso/gerak/pull/24), `E70`) |
| D21 | `gerak check` reports jumps the scroll explains when frames are slow or the scroll is fast | `engine.md` (Checking a page) | Built ([PR #21](https://github.com/chahyasantoso/gerak/pull/21), `E49`) |
| D22 | Shader uniforms and material values as pose keys on Three.js objects | `engine.md` (3D, Custom keys) | Built ([writers-plan.md](writers-plan.md), `E63`) |
| D23 | A side effect that runs when a value changes, and a time value for shaders | `engine.md` (Values) | Built ([writers-plan.md](writers-plan.md), `E64`) |
| D24 | A `cubic-bezier` ease | `engine.md` (moves reference) | Built ([writers-plan.md](writers-plan.md), `E65`) |
| D25 | `createThreeWriter` puts back the `visible` it read on its first write | `engine.md` (3D, Visible) | Built ([writers-plan.md](writers-plan.md), `E66`) |
| D26 | No exported type for the handle `scrollValue` returns | `gerak/dom` types | Built ([writers-plan.md](writers-plan.md), `E67`) |
| D27 | Writers that share one renderer render once per tick | `engine.md` (3D, `renderOnce`) | Built ([writers-plan.md](writers-plan.md), `E68`) |
| D28 | `replay` differs at 60 and 30 fps when `engine.smooth` follows a scroll value | `engine.md` (Same calls, same frames) | Limit; `replay`'s tolerance built ([PR #24](https://github.com/chahyasantoso/gerak/pull/24), `E62`) |
| D29 | Fixed WebGL canvases under a scrolling page | `engine.md` (3D); `gerak` skill (3D reference) | Fact; routed by [skills-plan.md](skills-plan.md) |
| D30 | Facts the reef site wrote code for that `gerak` already covers | `gerak` skill (references) | Built ([skills-plan.md](skills-plan.md), `E69`) |
| D31 | A writer that scrubs an image sequence or video time | plan only | Out |
| D32 | `gerak check` on a large WebGL site: slow, and its report decides nothing about the motion | `engine.md` (Checking a page) | Built ([PR #24](https://github.com/chahyasantoso/gerak/pull/24), `E58`–`E59`) |
| D33 | Agents do not find what `gerak` has: agent skills instead of one long document | `skills/`, `npx gerak skills` | Built ([skills-plan.md](skills-plan.md), `E69`); measured when the owner asks |
| D34 | `check` passes motion that is smooth but wrong | `engine.md` (Checking a page) | Built ([PR #24](https://github.com/chahyasantoso/gerak/pull/24), `E60`–`E61`); `expect` on a brief |
| D35 | The browser `check` sees only DOM boxes and `createThreeWriter` | `engine.md` (`registerReader`, Checking a page) | Built ([PR #24](https://github.com/chahyasantoso/gerak/pull/24), `E57`) |
| D36 | A writer's reader stays registered for the page's life | plan only | On a brief |
| D37 | A page that busy-waits on the frozen `performance.now()` hangs the page tools and leaves a renderer spinning | `engine.md` (Checking a page) | Built ([writers-plan.md](writers-plan.md), `E71`) |
| D38 | A time value that pauses and resumes with its elapsed time kept | plan only | On a brief |
| D39 | A motion module fed by `scrollValue` trails the scroll by one frame | `gerak` skill (scroll reference) | On a brief |
| D40 | A 3D object's drawn box counts a shadow catcher under it | plan only | On a brief |
| D41 | A `kick` on a `kick` still ringing settles away from rest | `engine.md` (Moves, `kick`'s `rest`) | Built (`E72`) |
| D42 | The Three.js reader keys an object by its Three.js id, which a loader assigns in arrival order | `engine.md` (3D, View) | Built (`E73`) |
| D43 | A px point on a world plane under a tilted camera: `unproject3d` takes a depth along the view | `engine.md` (3D), `gerak` skill (3d reference) | Fact |
| D44 | A run whose params follow a value, re-aimed when the layout changes | `engine.md` (Layout: containers, `run.change`) | On a brief |

Every plan named here is built; the items left wait on their trigger.

## From the reef site

D22–D35 come from the reef site (`C:\Data\dev\gerak-reef`, `findings.md`; plan
`C:\Data\dev\gerak-measure\plan\reef-plan.md`): a six-section scroll site with three WebGL layers, a rig, shaders and
a frame scrub, built on `gerak` with no change to `gerak`. Its 37 findings rows map to the items above, except rows
that need nothing from `gerak`: `playwright-core` is already an optional peer dependency, and lazy asset loading, a
memory-bounded decode window, a 2D caustic canvas, a buoyant-rise `Move` and a mesh handed between two canvases are
the site's own job. Decisions by the owner, 2026-12-04.

## From the cookie site

D40–D44 come from the Warm Batch cookie site (`C:\Data\dev\gerak-cookie`, `findings.md`), a rebuild of motion5's
cookie piece on `gerak`: a Three.js scroll site with a jar builder. D41–D44 are the owner's, 2026-12-04.

## On a brief

### D2: physics between elements (Gap 8)

Collisions and springs between parts. Gap 8's row says it gets its own plan when a brief needs more than a move.

- **Case for.** motion5's cookie burst crumbs on the floor with Rapier when the jar is sealed; jars filling with
  objects that settle on each other need contact.
- **Case against.** A physics step carries state from frame to frame, against what `gerak` promises: pure moves,
  seek, replay and the same frames at any frame rate. motion5 needed snapshot replay and a fast-forward fix to live
  with it. A crumb burst is ballistic arcs and bounces off a flat floor, which a move computes directly; real
  collisions can be simulated ahead of time into a path or keyframes, which seek.
- **Trigger.** A brief whose motion a move cannot compute, shown by building it with moves first.

Status:

- [x] `engine.md` says physics between elements is not covered and how a move covers bursts and bounces.
- [x] Decided by the cookie brief: a move is enough. All four scored cookie runs (`results.md` in the measure harness) built crumbs
  that burst, bounce and rest without a physics engine, deterministic in two runs.
- [x] Shape when built (owner, 2026-12-04): an add-on entry point, `gerak/physics`, the way `gerak/three` is one. It
  simulates ahead of time and hands the result over as `keyframes` stops or a path, so its motion seeks and replays;
  no step carries state from frame to frame.
- [x] The reef site agrees: its tide pool bakes contact between dropped specimens into `keyframes` stops at drop time
  and needs no physics step (`C:\Data\dev\gerak-reef\findings.md`, slice 9e).

### D3: horizontal scroll in `scrollValue`

`scrollValue` reads vertical scroll only, and `engine.md` says so.

- **Case for.** A carousel or gallery scrolled sideways (`overflow-x`) drives motion the same way.
- **Case against.** No brief scrolls sideways; the cookie's horizontal strip moves on vertical scroll, which works.
- **Trigger.** A brief with a sideways scroll container. The change is an `axis` option.

Status:

- [x] `engine.md` states "vertical only".
- [ ] Built when a brief needs it.

### D4: `remove` at a scene time in a timeline

`remove` has no `at`, so in a timeline's `build` it takes the node out at scene time 0; an element leaves a scene by
running to `opacity: 0` and stays in the page.

- **Case for.** A long reel with many short-lived elements keeps every one in the DOM until the end.
- **Case against.** Reels so far have tens of elements; particles, the case with hundreds, now draw on a canvas,
  where a node at opacity 0 costs nothing to draw.
- **Trigger.** A reel whose DOM size shows in a measure.

Status:

- [x] `engine.md` (Timeline) states it and the way to leave a scene.
- [ ] Built when a reel needs it.

### D36: a writer's reader stays registered for the page's life

`createDomWriter`, `createCanvasWriter` and `createThreeWriter` with `view` each register a reader on
`globalThis`, and nothing removes it, so a page that drops a writer keeps its reader, the canvas or camera it
holds, and its reads in every `check` frame.

- **Case for.** A page that rebuilds its engine (a route change, hot reload) keeps reading the old writers.
- **Case against.** Pages so far build one engine for their life; a writer has no `dispose` to hang it on.
- **Trigger.** A page that rebuilds its engine and shows stale reads or held memory.

Status:

- [ ] Built when a page rebuilds its engine.

### D38: a time value that pauses and resumes

`engine.time()` follows the engine clock, so a uniform driven by it cannot pause and resume with its elapsed time
kept; the reef site carried elapsed time by hand across stop and start.

- **Case for.** A live sea or ambient shader that stops off screen and resumes where it was.
- **Case against.** A `watch` on `time()` that adds the ticks it sees while a flag is on covers it in a few lines;
  no second page has asked.
- **Trigger.** A second page that pauses a time-driven uniform.

Status:

- [ ] Built when a second page needs it.

### D39: a motion module fed by `scrollValue` trails the scroll by one frame

A motion module reads no browser global, so the page feeds its scroll input from `scrollValue` through
`engine.watch`; the watch runs after the frame's writes, so the module's value draws one frame later.

- **Case for.** Scroll-linked motion that should sit exactly on the scroll: a pinned element, text tied to a line.
- **Case against.** One frame at 60 fps is 16 ms, and no page has shown it; `scrollValue` taking the value it sets
  (`{ into: value }`) would remove it.
- **Trigger.** A page where the lag shows, or a check finding it.

Status:

- [x] The scroll reference of the `gerak` skill states the lag.
- [ ] Built when a page shows it.

### D40: a 3D object's drawn box counts a shadow catcher under it

The Three.js reader's box is `Box3.setFromObject`, so a `ShadowMaterial` disc parented to a jar makes the jar read about
three times its width, and "held over text" fires on text the jar never covers.

- **Case for.** A shadow catcher under each object is a common way to ground a 3D object on a page.
- **Case against.** A page can keep the catcher outside the object's node, copying its matrix each render; the cookie
  site does this in about 8 lines.
- **Trigger.** A second page whose findings come from a shadow-only mesh.

Status:

- [ ] Built when the trigger is met: the reader leaves meshes that draw only shadows out of the box.

### D44: a run whose params follow a value

The cookie site keeps every layout-dependent run in a list and calls `run.change(params)` on each when the window
resizes. A run whose params are made from a value would be re-aimed by the engine when the value is set.

- **Case for.** A run cannot be left out of the re-aim, and the site's list and its loop go.
- **Case against.** It is a convenience over `run.change`, which already answers how a run takes new numbers, and on
  the cookie site it saves about 10 lines. With the layout in containers the page owns (`engine.md`, Layout), only
  runs that travel from one container's place to another's read layout numbers.
- **Trigger.** A second site with containers whose runs between containers still need re-aiming on resize, enough
  that the calls to `run.change` are a burden.

Status:

- [x] `engine.md` (Layout) states the container pattern and `run.change` for the runs between containers.
- [ ] Built when the trigger is met.

## Limits

### D5: `place` and `relayout` under a scaled or rotated ancestor

Both measure page px, so a page distance is a local `translate` only when no ancestor is scaled or rotated.

- **Why it stays.** Inverting ancestor transforms breaks with SVG and `perspective`, and lists that reorder rarely sit
  in a scaled or rotated parent.

Status:

- [x] `engine.md` states it (Ancestor limit).

### D6: `lensOf` with a view offset or film offset

`lensOf` reads position, turn, field of view and aspect; a camera with `setViewOffset` or a film offset is not matched.

- **Why it stays.** Only tiled or multi-screen rendering uses those.

Status:

- [x] `engine.md` (3D) states it.

### D7: a writer that throws; frame-rate parity for a run that throws

The engine survives a move that throws (Gap 25); a writer that throws is out of scope, and which tick catches a throw
depends on the frame rate.

- **Why it stays.** A throw is a defect in the page. The promise is that the loop keeps running, not that a defect
  replays the same.

Status:

- [x] `engine.md` (Elements and runs) states both.

### D8: a value run that starts at the set that ends it

A run on a value that starts at time `T`, when a set at `T` gives a number the move returns `null` for, rests at its
start pose: a set at `T` replaces the number at `T`, so the run never saw another.

- **Why it stays.** It follows from the one rule for values; making the run see "the number before" would give a set
  two numbers at one time.

Status:

- [x] `engine.md` (Values) states it.

### D28: live input and frame-rate parity

A page that sets a value from scroll or pointer events sets it when the browser delivers the event, which follows
the frames it draws, so motion driven by it (and `engine.smooth` after it) can differ by a few px between 60 and
30 fps. The reef carrier saw 1 to 6 px.

- **Why it stays.** Motion driven by time keeps the exact promise, which reels and the motion check need; a page never
  replays itself, so a few px between frame rates costs a viewer nothing. `replay`'s tolerance for scripts with
  scroll or hover steps is in `check-plan.md`.

Status:

- [x] `engine.md` (Same calls, same frames) states it.

## Out

### D9: rigs and IK

- **Case against.** motion5 carried a rig package; no brief so far (jar, reel, showcase, cookie) moves a skeleton.
- **Trigger.** A brief with a character or an arm that reaches.
- **Met once.** The reef site's octopus: pure FABRIK solved from rest each frame, a bone orienter and a `RigNode`
  writer routed beside `createThreeWriter` (193 lines), and a spine bent along a path by sampling `along` at `t + lead`
  and `t - lag` (35 lines). It replays the same over 558 frames, so a site-side rig keeps `gerak`'s promises.
  Stays *Out* until a second brief needs a rig (owner, 2026-12-04); the shared-renderer piece is D27.
- **Shape when built** (owner, 2026-12-04): an add-on entry point, `gerak/rig`, the way `gerak/three` is one; it costs
  nothing unless imported and needs no registration. A rig keeps the promises: solved from rest each frame, it seeks
  and replays.

Status:

- [x] `engine.md` says rigs are not covered.
- [x] Decided: one rig (the octopus) is not enough; built on the second.

### D10: compositor hand-off (`ScrollTimeline`)

Running scroll-linked transforms on the browser's compositor instead of the main thread.

- **Case for.** motion5 used it for the cookie's scroll beats; it keeps scroll motion smooth when the main thread is
  busy.
- **Case against.** The browser would animate what the engine thinks it owns: two owners for one pose, the defect
  this project cares most about. `check` and `replay` would also see frames the engine did not compose.
- **Trigger.** A measured page that drops frames on scroll with the engine on the main thread.

Status:

- [x] `engine.md` (Scroll) says scroll motion runs on the main thread.

### D11: built-in MP4 and audio export

`gerak render` writes PNG frames; `engine.md` gives the `ffmpeg` command that makes a video with audio from them.

- **Case against.** Wrapping one `ffmpeg` command adds a binary dependency for a line the docs already give.

Status:

- [x] `engine.md` states the frame files and the `ffmpeg` command.

### D31: a writer that scrubs an image sequence or video time

The reef site built `FrameSequence` (about 285 lines): a 0..1 value to the nearest decoded frame, a decode queue and a
sliding decode window.

- **Case against.** Most of it is asset loading and memory, not motion; the motion part is a value choosing a frame to
  draw, which `engine.watch` (`writers-plan.md`) covers, and `engine.md` will show it.

Status:

- [x] Decided (owner, 2026-12-04).

### D14: a player layer for `createTimeline` and `replay`

Both play an engine's calls back (on a fresh engine and a manual clock); the engine keeps no history for them.

- **Case against.** Moving them changes import paths and nothing else; `core` is DOM-free either way.

Status:

- [x] Decided: left where they are.

## Measure first

### D12: ticks compose every live element

A call costs what it can change (Batch G), but each tick still composes every live element, settled ones too.

- **Case for.** A page with ten thousand mostly idle elements would spend its frame composing poses that do not move.
- **Case against.** It is linear: 2000 moving particles take about 4 ms a tick in Node with a writer that does
  nothing. An awake set must stay exact for value runs, lane weights and followers.
- **Trigger.** A measure where idle elements cost a visible share of the frame.

Status:

- [ ] Measured on a page with many idle elements.

### D13: a removed element's entry waits in the start-time queue

An element removed before its scheduled start keeps its entry until the clock passes that time and a call is made.

- **Case for.** The entry holds the element's state in memory.
- **Case against.** Only elements scheduled ahead and removed early have one, and each leaves at its time.
- **Trigger.** A page that schedules many elements far ahead and removes them early.

Status:

- [ ] Measured or fixed when such a page appears.

### D17: `gerak check` may report a jump when a sticky element unpins

In the first cookie runs, a `gerak` agent raised its script's `jump` to 120 px because `check` reported 59 px steps on
pinned dots and a note card as the page scrolled past their unpin; the scroll-aware allowance is meant to cover a step
the scroll itself makes.

- **Case for.** An agent that loosens `jump` to silence a false report also stops `check` from catching real jumps.
- **Case against.** Seen once, on a run later discarded; it may be a real step on that page.
- **Trigger.** Reproduce first: a page with a `position: sticky` element, scrolled past its unpin by a `check` scroll
  step. If `check` reports a jump the scroll explains, fix the allowance with a test that fails without the fix.

Status:

- [x] Not reproduced. `check` is clean while a sticky element unpins mid-scroll. This holds with scroll steps of 400 ms
  and 1500 ms on `test/tools/pages/scroll.html` with its sticky wrapper cut to 900 px. It also holds on the original
  cookie page with `jump` at its default. E26's clean scroll test now crosses that unpin.

### D19: a tool that lists an element's running moves (motion5's `read`)

motion5's `read` printed each element's moves, one line per property. In the cookie measure, one `gerak` agent read
`gerak`'s compiled source to learn how a run starts and what it replaces.

- **Case for.** Answers "what is moving this, and from where" from the live page instead of the source.
- **Case against.** D16's `engine.md` facts may answer the same question for less.
- **Trigger.** A measure the owner asks for shows an agent still reading `gerak`'s source or probing why a pose moves.
- **Met once.** On the reef site a worker read `gerak/dist/three/writer.js` to learn why the octopus stayed hidden
  (D25). `check-plan.md`'s "drawn differs from written" rule (`E60`) answers that question from the report, so this
  waits for an agent reading the source after `E60` is built.

Status:

- [ ] Decided by the next measure after `E60`.

### D20: dropped frames on the real clock (motion5's `fps`)

motion5's `fps` ran a page on the machine's clock and reported dropped frames. `gerak`'s tools run virtual time, so
none measures real frame cost.

- **Case for.** D10 (compositor hand-off) and D12 (composing idle elements) both wait for exactly this measure.
- **Case against.** No brief has shown a dropped frame yet.
- **Trigger.** When D10 or D12 is taken up.
- **Met.** The reef site wrote its own probe (`tools/probe-sections.mjs`: serves the build and reports frame ms per
  section). With the GPU launch and `--real` in `check-plan.md`, it is a small addition there (`E70`).

Status:

- [x] Moved to `check-plan.md` (owner, 2026-12-04).

