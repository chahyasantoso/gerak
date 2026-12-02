# Deferred: what the gaps plan left out, and when each is built

## Goal

An agent or developer deciding what `gerak` builds next uses this plan to see everything the gaps plan deferred or
scoped out, why, where a user reads about it today, and what would make it worth building. Each item has a decision
and a status; an item is built only after it moves into a plan of its own (or a batch of `gaps-plan.md`) with its
invariant, single owner and test.

## How to read it

- **Decision.** *Build next*: the next batch. *Built*: done on `main`. *On a brief*: built when a brief needs it,
  with the trigger named. *Limit*: stays as it is and is documented as a fact. *Out*: not built unless a brief
  proves it, and the case against is recorded. *Measure first*: built only when a measure shows the cost.
- **Status** is a checklist: `[x]` is done on `main`, `[ ]` is not.
- **Documented** says where a user of `gerak` reads about the item today; "plan only" means a user is not told.

## Summary

| # | Item | Documented | Decision |
| --- | --- | --- | --- |
| D1 | 3D transforms on DOM elements (`rotateX`, `rotateY`, `depth`, `perspective`) | `engine.md` (Pose) | Built |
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
| D15 | `gerak check` cannot follow Three.js objects | `engine.md` (3D, Checking a page) | Built |
| D16 | Agents hand-write 3D and input plumbing that gerak exports | `engine.md` (3D, Elements and runs, `arc`, every export's entry; `gerak docs`) | Built |
| D17 | `gerak check` may report a jump when a sticky element unpins | plan only | Not reproduced |
| D18 | No tool reads poses or takes frames after script steps (motion5's `probe`, `frames`) | `engine.md` (Checking a page) | Built |
| D19 | No tool lists an element's running moves (motion5's `read`) | plan only | Measure first |
| D20 | No tool measures dropped frames on the real clock (motion5's `fps`) | plan only | Measure first |
| D21 | `gerak check` reports jumps the scroll explains when frames are slow or the scroll is fast | `engine.md` (Checking a page) | Build next |

## Build next

### D21: `check` reports jumps the scroll explains

In the cookie re-run (measure harness, `results.md`), `check` reported 2–18 jumps of 300–900 px on both `gerak`
pages. The frozen scorer found none on the same pages, and `check` reports them on an idle machine too. Both arms
spent their second half chasing these reports, and the arms cost 185 and 235 against plain's 87.

Three facts of `check`'s real sessions make them:

- A scroll step sets the scroll by wall time, so after a slow frame (software WebGL draws a frame in 50–800 ms) it
  leaps hundreds of px in one frame, and a pose tied to the scroll leaps with it, faster than the scroll when the page
  says so.
- A page that reads the scroll in its scroll events answers one frame late, since the event fires in the frame after
  the scroll. A reading's `scrollY` is then a frame ahead of its poses, and the allowance adds only the scroll between
  the same two readings, so a scroll that stops or starts leaves a pose step with no scroll to explain it.
- A fixed 40 px per 1/60 s calls fast smooth motion a jump: a cookie flying across the screen in 560 ms.

The measure's scorer has no such reports. Its rule calls a step a jump only when it is also over 3 times its
neighbouring steps, and `check` takes that rule, so one definition of a jump serves both.

- **Case for.** A false report costs an agent more than any doc saves, and an agent that loosens `jump` stops `check`
  from catching real jumps.
- **Case against.** None: the scorer's virtual time shows the pages are smooth.
- **Trigger.** Now.

| # | Invariant | Owner | Test |
| --- | --- | --- | --- |
| E49 | A step is a jump when it is above `jump` px per 1/60 s plus the scroll between its frames, and over 3 times the element's neighbouring steps both in px (motion paced by frames) and in px per 1/60 s (motion paced by time). An element's first and last steps are compared with their one neighbour. In `check`'s real sessions, a scroll step moves the page the same distance every animation frame, taking `ms` at 60 fps and longer when frames are slow. A page moving an element 1.5 px per px scrolled in its scroll events reports no jump with a 500 ms frame every tenth frame and at full speed, and stepping the element 600 px at mid-scroll it reports a jump in both. | `tools` (`page.ts`: `jumps`, `scrollReal`) | `jumps.test.ts`: fast smooth motion, a pose a frame behind the scroll, a slow frame, a frame-paced pose across a slow frame, snaps (fail with the old rule). `scroll-steps-browser.test.ts` with `scroll-slow.html`: the stalled case fails with the wall-time scroll |

Status:

- [ ] Built and merged. With it, `check` reports no jump on either `gerak` cookie page, matching the scorer.
- [ ] The cookie re-run repeated, one arm at a time.

### D1: 3D transforms on DOM elements

Gap 9 built 3D for Three.js only and left "a CSS 3D writer" for a brief; without it, `rotateX` and `rotateY` on a DOM
element would be CSS variables and the DOM writer's transform 2D.

- **Case for.** Batch G's smoothed pointer exists for tilt and parallax, and the commonest tilt is a DOM card turning
  toward the cursor; a card flip is the same need. Today both need a `custom` writer per page. The change is bounded:
  one transform order, one perspective rule, and the angle units `space3d.ts` already owns.
- **Case against.** `z` is already `z-index` on the DOM writer, so a depth key needs another name, and `perspective`
  belongs to the parent in CSS; both are decisions, not obstacles.
- **Trigger.** Now: the smoothed pointer's main use cannot be written without it.

**Spec.** An agent tilting a DOM card toward the cursor, flipping it, or pushing it toward the viewer writes the turn
in the pose as it does for a Three.js object, and the DOM writer draws it.

- **Keys.** `cssTransform` in `src/dom/index.ts` owns the DOM transform and gains `rotateX` and `rotateY` (degrees,
  CSS's own `rotateX()` and `rotateY()`: positive `rotateY` turns the right edge away from the viewer, positive
  `rotateX` the top edge), `depth` (px toward the viewer, CSS's `translateZ`; `z` stays `z-index`) and `perspective`
  (px, the element's own `perspective()`; written only when finite and above 0). These keys leave the CSS-variable
  path, as `x` and `rotate` do.
- **Order.** `perspective(p)`, then `translate(x, y)` (or `translate3d(x, y, depth)` when the pose carries `depth`),
  then the turns in `EULER_ORDER_3D` order (`Z` is `rotate`, `X` is `rotateX`, `Y` is `rotateY`: `rotate rotateX
  rotateY` for `"ZXY"`), read from `space3d.ts` so the DOM and Three.js turn in one order, then `scale`, `scaleX`,
  `scaleY`. Each part appears only when the pose carries its key, so a pose without the new keys gives the same string
  as now.
- **Perspective.** A card is usually given `perspective` in its rest pose (`engine.element(card, { perspective: 800 })`);
  cards that share one vanishing point take CSS `perspective` on their parent instead, which the page writes. Back
  faces, `transform-style: preserve-3d` and `transform-origin` stay the page's CSS.
- **Docs.** `engine.md`'s Pose section names the new keys, the order and both ways to give perspective; the
  smoothed-value example tilts a DOM card again.

| # | Invariant | Owner | Test |
| --- | --- | --- | --- |
| E43 | `cssTransform` writes `perspective`, `translate3d` for `depth`, the turns in `EULER_ORDER_3D` order and the scales, each only when carried, and a pose with only the old keys gives the same string as before; `perspective` at 0, below or non-finite is left out; in Chromium the element's computed matrix equals the matrix of that sequence, a dropped `rotateY` or `depth` is cleared, `rotateX`, `rotateY`, `depth` and `perspective` set no CSS variable, and other keys still do. | `dom` (`cssTransform`) | `css-transform.test.ts`; `e8-dom-browser.test.ts` in Chromium |

Status:

- [x] `engine.md`'s Pose section names the keys, the order and both ways to give perspective; its smoothed-value
  example tilts a DOM card.
- [x] A batch spec: keys, transform order, perspective, invariant, owner, test.
- [x] Built and merged.

### D15: `gerak check` follows Three.js objects

`gerak check` and `replay` follow DOM elements by a CSS selector and an attribute, so they cannot see a Three.js
object. In the cookie measure, a `gerak` agent had no tool to check its 3D motion and fell back on screenshots and
its own Playwright probes, the same as the plain agents, which cancels what `gerak` saves.

- **Case for.** The cookie measure's two `gerak` runs cost 16–23% more than plain; checking 3D by hand was the
  largest step neither arm could hand to a `gerak` tool.
- **Case against.** It adds a page-side reader to `gerak/three`; the projection already exists (`lensOf`,
  `project3d`), so the cost is the reader and the script field.
- **Trigger.** Now.

**Spec.** An agent checking a page that moves Three.js objects names them in its script, as it names DOM elements,
and `gerak check` reports their jumps and settling the same way.

- **Page side.** `createThreeWriter({ render, view? })` with `view: { camera, canvas }` (a `PerspectiveCamera` and
  the canvas it draws on): the writer adds a reader to a list on `globalThis` that the tools read. The reader takes
  object names and returns every live object the writer has written with one of them: its world position projected
  through `lensOf(camera)` and `project3d` (the one projection owner) onto the canvas's CSS box, in viewport px,
  keyed `name#id` with Three's `object.id`, and `hidden` when it or an ancestor has `visible` false (the writer's
  opacity 0) or it is behind the camera. `detach` drops the object from the reader.
- **Script.** `Script` gains `three?: readonly string[]`, the object names to follow; `track` and `name` become
  optional as a pair, and a script names the pair, `three`, or both. Shown objects join the DOM entries in every
  frame and go through the same jump allowance, settle and overlap comparison.
- **Docs.** `engine.md`'s 3D section and the `check` section name the option and the field.

| # | Invariant | Owner | Test |
| --- | --- | --- | --- |
| E46 | With `createThreeWriter({ render, view })` and a script naming objects in `three`, `check` and `replay` follow each written object with one of those names at its projected centre in CSS px (equal to `lensOf` + `project3d` within 0.5 px), skip it while hidden, and apply the DOM rules to it: a page whose object snaps 200 px in one frame reports a jump, the same page easing it reports none, and a page without `view` or a script without `three` behaves as before. | `three` (reader), `tools` (follow) | `page-tools.test.ts` with the Three.js fixture page |

Status:

- [x] Spec: reader, script field, invariant, owner, test.
- [x] Built and merged.

### D16: agents hand-write 3D and input plumbing that `gerak` exports

Every cookie run, `gerak` and plain, wrote by hand: scroll and pointer fed into values and smoothed, a DOM button's
centre placed in the scene, and their own probes. `gerak` exports `scrollValue`, `engine.smooth`, `unproject3d` and
`lensOf`, but its agents read the whole of `engine.md` (~30k characters, ~8k tokens carried through every turn) and
still wrote these themselves, and one read `gerak`'s compiled source to learn how moves start and replace.

- **Case for.** The docs are a fixed cost on every `gerak` run that plain never pays; they pay for themselves only
  when they answer what an agent would otherwise work out or probe.
- **Case against.** None, once the list comes from the arms' own code rather than a guess.
- **Trigger.** Now, after D15 (its docs name what `check` follows in 3D).

**The list.** From the four `gerak` cookie pages (`C:\Data\dev\gerak-arms\cookie-gerak-*`, the two discarded runs,
and `C:\Data\dev\gerak-arms\run2\cookie-gerak-*`, the two scored ones) and their transcripts:

| Written by hand | Runs | What `gerak` has | Decision |
| --- | --- | --- | --- |
| A DOM button's centre as a world point: NDC built from `getBoundingClientRect`, `Vector3.unproject`, a ray cut at `z = 0` | 4 of 4 | `place`, `lensOf`, `unproject3d`; `engine.md` states it for "a DOM slot" only | Fact: the 3D section states it for any DOM node's centre, with the depth of the plane the object moves in |
| A burst started 560 ms after a click by a `requestAnimationFrame` loop polling `performance.now()` or `clock.now()` | 4 of 4 | `run(..., { at })`; a new element writes its rest pose at once | Fact: an element made now with a run `at` later shows its rest pose until then, so the rest pose is what it shows while it waits (`opacity: 0` to wait unseen), and `remove()` before `at` takes it out unseen |
| `arc` probed with a script over four heights, then dropped for a hand-written flight | 1 probed, 4 of 4 own flight | `arc`'s `height` says "in px; up is negative `y`" | Fact, in `arc`'s source comment: `height` lifts the middle toward negative `y` in `y`'s own units, so a Three.js lift (`y` up) is a negative height |
| `clamp`, `mix`, a smoothstep | 4 of 4 | `clamp`, `mix`, `ease`, `keyframes` with `scrub` | None: one-line helpers |
| Scroll px fed into `engine.value` from a scroll listener | 4 of 4 | `scrollValue` (a 0 to 1 share) | None: a value is the app's own number |
| Arrival times (`landAt`) kept to choose a re-aim | 4 of 4 | Runs take over from pose and speed | None: the page's own choice |
| Probe scripts and screenshots at scroll positions; `render` on `#hash` anchors to see a section | 3 of 4 | D18 | Done by D18 |
| No `check` of the 3D motion | 4 of 4 | D15 | Done by D15 |
| `jump` raised to 120 px | 1 of 4 | — | D17 |
| `gerak`'s compiled source and `.d.ts` read for signatures (`timed.js`, `follow.js`, `three/writer.js`, `element.d.ts`, `engine.d.ts`, `types.d.ts`, `seeded`) | 2 of 4, both discarded runs | `engine.md` names 42 of the 48 runtime exports; 10 have no entry of their own | `gerak docs <name>` below |

- **`gerak docs <name>`.** As motion5's `docs`: prints the one entry of `engine.md` that defines `name`, a list item
  that starts with `` `name`` or ``**`name`**`` (the moves section is that list, written by `npm run reference`).
  `gerak docs` alone lists every name with an entry. `engine.md` stays the one owner of every entry and is read
  whole; `docs` is how an agent finds one entry again without reading the page or the source.
- **Every export has an entry.** Each runtime export of `gerak`, `gerak/moves`, `gerak/dom` and `gerak/three` has
  exactly one defining entry. The 10 without one get it: `createEngine`, `createManualClock`,
  `createCollectingWriter`, `identity`, `EULER_ORDER_3D`, `ease`, `createFrameClock`, `cssTransform`, `isDomNode`,
  `routeWriters`.

| # | Invariant | Owner | Test |
| --- | --- | --- | --- |
| E48 | Every runtime export of the four entry points has exactly one defining entry in `engine.md`, `gerak docs <name>` prints that entry and exits 0, an unknown name exits 1 naming the closest names, and `gerak docs` lists every name. | `tools` (docs), `engine.md` (entries) | `docs.test.ts`: every export found once, the printed entry equals the page's, the unknown name |

Status:

- [x] The list, from the arms' code, with a decision per piece.
- [x] `engine.md` facts written.
- [x] `gerak docs <name>` built, every export with an entry.

### D18: poses and frames after script steps (motion5's `probe` and `frames`)

Every cookie run, `gerak` and plain, wrote its own Playwright script to read positions and took screenshots at chosen
scroll positions (4 to 9 images a run). `gerak render --sheet` samples time only, so it cannot show the page after a
scroll or a click. motion5 had both as commands: `probe` (each match's box, centre, transform, opacity at given
times) and `frames --at` (a PNG per time and one labelled sheet).

- **Case for.** It replaces the probe script and most image reads every run paid for.
- **Case against.** More tool surface; held down by building it on the existing script runner, not as new commands
  with their own loaders (motion5's tools grew to ~9k lines across 20 commands).
- **Trigger.** Now, after D15, whose Three.js reader it reuses.

**Spec.** An agent checking its page asks for numbers and pictures at named moments of its own script, and gets them
from the same run `check` makes.

- **Probe.** A script step `{ "probe": "<label>", "after": ms }` records, at that moment, every followed DOM element
  and Three.js object, shown or hidden: centre `x`, `y` and `width`, `height` in CSS px, `opacity`, `hidden`. A DOM
  element's opacity multiplies its ancestors'; a Three.js object's size is its world bounding box projected onto the
  canvas, and its opacity the last one the writer wrote (1 when none), so D15's reader returns these too. `check`
  prints `probes` by label in its JSON, px rounded to 0.1 and opacity to 0.01.
- **Frame.** A step `{ "frame": "<label>", "after": ms }` takes a viewport screenshot at that moment;
  `check --sheet <file>` writes all of them as one sheet, each tile labelled with its label (and its size under
  `--sizes`). `contactSheet` stays the one sheet owner and takes a label and size per tile; `render --sheet` passes
  `frame-00012 · 400 ms` as before.
- **One session.** `check`'s two sessions run on real time, so their moments are not exact. When a script has probe
  or frame steps, `check` adds one `virtualSession` at 60 fps beside them, on the same browser and server, and takes
  both there, after the frames drawn up to that moment; that session's frames decide nothing else. The real sessions
  wait out a probe or frame step's `after` (unchanged by `slow`) and do nothing at it. Labels are unique per kind.

| # | Invariant | Owner | Test |
| --- | --- | --- | --- |
| E47 | A script's `probe` step reports each followed element and Three.js object at that moment (equal to `__gerakRead` and the D15 reader at that frame), a `frame` step adds one labelled tile to `--sheet`, both after earlier scroll and click steps, and a script without them gives the same `check` result as before. | `tools` | `page-tools.test.ts`: a page moved by scroll and click, probed and framed at labels |

Status:

- [x] Built after D15 and merged.
- [ ] Shown by the next measure the owner asks for: fewer probe scripts and image reads.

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

## Out

### D9: rigs and IK

- **Case against.** motion5 carried a rig package; no brief so far (jar, reel, showcase, cookie) moves a skeleton.
- **Trigger.** A brief with a character or an arm that reaches.

Status:

- [x] `engine.md` says rigs are not covered.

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

Status:

- [ ] Decided by the next measure the owner asks for.

### D20: dropped frames on the real clock (motion5's `fps`)

motion5's `fps` ran a page on the machine's clock and reported dropped frames. `gerak`'s tools run virtual time, so
none measures real frame cost.

- **Case for.** D10 (compositor hand-off) and D12 (composing idle elements) both wait for exactly this measure.
- **Case against.** No brief has shown a dropped frame yet.
- **Trigger.** When D10 or D12 is taken up.

Status:

- [ ] Built when D10 or D12 needs its measure.
