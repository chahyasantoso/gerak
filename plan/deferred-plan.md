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
| D3 | Horizontal scroll in `scrollValue` | `engine.md` (Scroll, `axis`) | Built ([PR #30](https://github.com/chahyasantoso/gerak/pull/30), `E79`) |
| D4 | `remove` at a scene time in a timeline | `engine.md` (Elements and runs, Timeline) | Built ([PR #34](https://github.com/chahyasantoso/gerak/pull/34), `E85`, `E86`) |
| D5 | `place` and `relayout` under a scaled or rotated ancestor | `engine.md` (Ancestor limit) | Limit |
| D6 | `lensOf` with a view offset or film offset | `engine.md` (3D) | Limit |
| D7 | A writer that throws; frame-rate parity for a run that throws | `engine.md` (Elements and runs) | Limit |
| D8 | A value run that starts at the set that ends it rests at its start pose | `engine.md` (Values) | Limit |
| D9 | Rigs and IK | `engine.md` (Rigs) | Built ([PR #32](https://github.com/chahyasantoso/gerak/pull/32), `E82`) |
| D10 | Compositor hand-off (`ScrollTimeline`) | `engine.md` (Scroll) | Out |
| D11 | Built-in MP4 and audio export | `engine.md` (`ffmpeg` command) | Out |
| D12 | Ticks compose every live element, settled ones too | `engine.md` (Elements and runs) | Built ([reach-plan.md](reach-plan.md), `E119`) |
| D13 | A removed element's entry waits in the start-time queue | nowhere | Built ([PR #34](https://github.com/chahyasantoso/gerak/pull/34), `E85`) |
| D14 | `createTimeline` and `replay` sit in `core` and `tools`, not a player layer | nowhere | Out |
| D15 | `gerak check` cannot follow Three.js objects | `engine.md` (3D, Checking a page) | Built ([PR #15](https://github.com/chahyasantoso/gerak/pull/15), `E46`) |
| D16 | Agents hand-write 3D and input plumbing that gerak exports | `engine.md` (3D, Elements and runs, `arc`, every export's entry; `gerak docs`) | Built ([PR #17](https://github.com/chahyasantoso/gerak/pull/17), `E48`) |
| D17 | `gerak check` may report a jump when a sticky element unpins | plan only | Not reproduced |
| D18 | No tool reads poses or takes frames after script steps (motion5's `probe`, `frames`) | `engine.md` (Checking a page) | Built ([PR #15](https://github.com/chahyasantoso/gerak/pull/15), `E47`) |
| D19 | No tool lists an element's running moves (motion5's `read`) | `engine.md` (Elements and runs, Debugging) | Built ([gorengan-plan.md](gorengan-plan.md), `E94`) |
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
| D36 | A writer's reader stays registered for the page's life | `engine.md` (Pose, 3D, Particles) | Built ([PR #33](https://github.com/chahyasantoso/gerak/pull/33), `E83`, `E84`) |
| D37 | A page that busy-waits on the frozen `performance.now()` hangs the page tools and leaves a renderer spinning | `engine.md` (Checking a page) | Built ([writers-plan.md](writers-plan.md), `E71`) |
| D38 | A time value that pauses and resumes with its elapsed time kept | plan only | Built ([timing-plan.md](timing-plan.md), T4) |
| D39 | A motion module fed by `scrollValue` trails the scroll by one frame | `gerak` skill (scroll reference) | Built ([timing-plan.md](timing-plan.md), T5 and T6) |
| D40 | A 3D object's drawn box counts a shadow catcher under it | plan only | On a brief |
| D41 | A `kick` on a `kick` still ringing settles away from rest | `engine.md` (Moves, `kick`'s `rest`) | Built (`E72`) |
| D42 | The Three.js reader keys an object by its Three.js id, which a loader assigns in arrival order | `engine.md` (3D, View) | Built (`E73`) |
| D43 | A px point on a world plane under a tilted camera: `unproject3d` takes a depth along the view | `engine.md` (3D), `gerak` skill (3d reference) | Fact |
| D44 | A run whose params follow a value, re-aimed when the layout changes | `engine.md` (Layout: containers, `run.change`) | On a brief |
| D45 | Stepping a move on a frame grid ("on twos", 8 or 12 fps) under a smooth camera | `engine.md` (moves reference, `stepped`) | Built ([PR #29](https://github.com/chahyasantoso/gerak/pull/29), `E76`) |
| D46 | A canvas scene with a camera: a writer whose flush draws the whole frame from all poses | `engine.md` (Particles) | Fact ([PR #28](https://github.com/chahyasantoso/gerak/pull/28)) |
| D47 | `keyframes` eases each stop from rest, so chained stops kink in speed | `engine.md` (moves reference, `keyframes` `smooth`) | Built ([PR #29](https://github.com/chahyasantoso/gerak/pull/29), `E75`) |
| D48 | A timed reel's module check: probes shift the slow pass, so `settledOff` misfires | `engine.md` (Checking the motion) | Fact ([PR #28](https://github.com/chahyasantoso/gerak/pull/28)) |
| D49 | A derived node (a pose made from other nodes' poses each tick) | `engine.md` (Values, `derive`) | Built ([PR #32](https://github.com/chahyasantoso/gerak/pull/32), `E81`) |
| D50 | `render --loop` with a looping timeline compares a frame with itself | `engine.md` (Checking a page) | Built ([PR #31](https://github.com/chahyasantoso/gerak/pull/31), `E80`) |
| D51 | Page tools on a canvas-heavy page: load-time canvas work runs in software | `engine.md` (Checking a page) | Fact ([PR #28](https://github.com/chahyasantoso/gerak/pull/28)) |
| D52 | Crossings on any value, fired in the order they are passed, also on a smoothed value | `engine.md` (Values, `engine.cross`) | Built ([PR #30](https://github.com/chahyasantoso/gerak/pull/30), `E77`) |
| D53 | An intended cut on an element the check would call a jump | `engine.md` (Elements and runs, `element.cut()`) | Built ([PR #30](https://github.com/chahyasantoso/gerak/pull/30), `E78`) |
| D54 | A smoothed value that lands at once on a deliberate move | `engine.md` (Values, `set(n, { jump: true })`) | Built ([PR #30](https://github.com/chahyasantoso/gerak/pull/30), `E78`) |
| D55 | Lenis-like smooth scroll on a page of fixed layers is `engine.smooth` on the scroll value | `engine.md` (Values); `gerak` skill (scroll reference) | Fact ([PR #28](https://github.com/chahyasantoso/gerak/pull/28)) |
| D56 | A move's start leaves out a key nothing has written, so a `kick` on a missing `scale` takes it to 0 | `engine.md` (Moves) | Built ([gorengan-plan.md](gorengan-plan.md), `E87`) |
| D57 | A `kick` in an `add` lane, kicked again while it rings, settles off neutral unless it names `rest` | `engine.md` (Moves, `kick`'s `rest`) | Built ([gorengan-plan.md](gorengan-plan.md), `E88`) |
| D58 | Visually hidden text (the screen-reader-only pattern) counts as text held over | `engine.md` (Checking a page) | Built ([gorengan-plan.md](gorengan-plan.md), `E89`) |
| D59 | The motion check reports steps too small to see ("the largest 0") | `engine.md` (Checking the motion) | Built ([gorengan-plan.md](gorengan-plan.md), `E90`) |
| D60 | A layer covered by another layer is judged by the motion check | `engine.md` (Checking the motion) | Limit |
| D61 | A page can give a motion module no `clock`, and the check, which gives one, does not notice | `engine.md` (Checking the motion) | Built ([gorengan-plan.md](gorengan-plan.md), `E91`) |
| D62 | A page-check scroll step takes only a 0 to 1 share | `engine.md` (Checking a page) | Built ([gorengan-plan.md](gorengan-plan.md), `E92`) |
| D63 | `gerak docs` has no entries for methods | `engine.md` (every method); `gerak docs` | Built ([gorengan-plan.md](gorengan-plan.md), `E93`) |
| D64 | No documented way to use `gerak` from a project beside it | `engine.md`, `docs/AGENTS.user.md` | Built ([gorengan-plan.md](gorengan-plan.md)) |
| D65 | A second `remove` while an exit plays does nothing, and no call stops every run on a lane | `engine.md` (Elements and runs) | Built (`E95`, `E96`) |
| D66 | `loop` throws when its move ends before `ms`; `oscillate` with a `phase` jumps on its first frame | `engine.md` (Moves) | Built (`E97`, `E98`) |
| D67 | `place` reads only the layout box, never where the node is drawn | `engine.md` (Layout) | Built (`E99`) |
| D68 | A `drawnDiffers` finding does not name the CSS transition or animation behind it | plan only | Built ([timing-plan.md](timing-plan.md), T3) |
| D69 | A page with a derived element never sleeps, and works every derived pose out again each frame | `engine.md` (Values, `derive`) | Built (`E100`, `E101`) |
| D70 | A move's read of another element throws when rounding puts its time just under the horizon | nowhere | Built (`E102`) |
| D71 | The canvas writer measures its canvas at every draw, which makes the browser lay out the page | `engine.md` (Particles) | Built (`E103`) |
| D72 | A `follow` whose target rests still asks for a frame each tick, since it never ends | `engine.md` (Moves, `follow`) | Built ([timing-plan.md](timing-plan.md), T2) |
| D73 | A page cannot have a node drawn ahead, or let go of drawings that fill a phone's memory | `engine.md` (Pose, `writer.drawing`) | Built (`E111`, `E112`) |
| D74 | Dragging and throwing are built by hand on every page | `engine.md` (Dragging) | Built ([reach-plan.md](reach-plan.md), `E113`, `E114`, `E115`) |
| D75 | Each part of a page honours reduced motion by itself, or does not | `engine.md` (Reduced motion) | Built ([reach-plan.md](reach-plan.md), `E116`) |
| D76 | No tool shows late frames on a phone in the hand | `engine.md` (On a phone) | Built ([reach-plan.md](reach-plan.md), `E117`) |
| D77 | A node left `"ahead"` is drawn in every frame | `engine.md` (Pose, `writer.drawing`) | Built ([reach-plan.md](reach-plan.md), `E118`) |
| D78 | A crowd or a word is one `derive` per element, and its members are fixed | `engine.md` (Values, `deriveAll`) | Built ([reach-plan.md](reach-plan.md), `E120`) |
| D79 | An engine cannot be ended | `engine.md` (`engine.dispose`, at the top) | Built ([reach-plan.md](reach-plan.md), `E121`) |
| D80 | A page script cannot drag or press a key | `engine.md` (Checking a page) | Built ([reach-plan.md](reach-plan.md), `E122`) |
| D81 | A camera for a set of elements: one move for many nodes, by depth | plan only | On a brief |
| D82 | An element that changes size keeps its corners and text unstretched | plan only | On a brief |

Every plan named here is built, and the items left wait on their
trigger.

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

## From the kite reel

D45–D51 come from the kite reel (`C:\Data\dev\kite-reel`, `findings.md`): a 30 s vertical Ukiyo-e reel drawn on one
2D canvas, every pose from one motion module in a `createTimeline`, checked clean by `gerak check` and
`gerak render --verify`, with no change to `gerak`. It also meets D9's trigger a second time (below). D52–D55 come
from its scroll page (a picture-book retelling with a smoothed scroll). The owner decided on 2026-12-06 to build
D45–D55 and D9 now, triggers or not, in [kite-plan.md](kite-plan.md). Two of its findings need nothing from `gerak`:
`gerak` counting in ms where the reel's page tools count in seconds (a one-line helper), and two cameras in one frame
(each camera is a plain element).

## From the gorengan site

D56–D64 come from the gorengan site (`C:\Data\dev\gerak-gorengan`, `docs/gerak-feedback.md`): sections 1 to 3 of a
scroll site for a fried-snack stall, with tapped menu rolls, a drop into an order pill and letter reveals, built on
`gerak` with no change to `gerak`. It also meets D19's trigger. D19, D56–D59 and D61–D64 are built in
[gorengan-plan.md](gorengan-plan.md). D60 is a limit, which `engine.md` states.

D69–D72 come from the site's second round (`web/`, items 8, 17, 19 and 20 of the same file): 279 elements, most of them
derived. At rest the page asked for every frame and wrote nothing. The owner asked on 2026-12-23 to build D69, with
D70 and D71 beside it. D72 is the same waste through `follow`, which the site does not use: the engine cannot tell that
a move will give the same pose again, so it needs a way for a move to say it only repeats what it reads.

## From the Flutter port

D65–D68 come from gerak-flutter's shop example (`C:\Data\dev\gerak-flutter`, branch `shop-example`,
`packages/gerak_flutter/examples/shop/HANDOVER.md`), where the Dart port gained `remove(now: true)`,
`element.stop(lane:)`, a `loop` that holds, `oscillate`'s `fromRest`, `place(node, drawn: true)` and a scene check that
names what else animates a node. Its other changes are Flutter only: drawing a run in the frame it starts (the
browser's next animation frame comes before paint), an owner mixin for widget state, notch padding for the check, and
a warning for a widget no element writes. The owner asked on 2026-12-17 to log D65–D68 here and leave the port for now,
then on the same day to build D65–D67; D68 stays proposed.

D73 comes from items 21, 28 and 30 of the same file. The owner asked for it on 2026-12-24.

### D73: when a node is drawn

A page that draws a cart and a market ahead, so that they appear with no late frame, fills the drawing memory of an
app's own browser, and a panel that opens then is cut off. The page needs both halves: draw this now, and let it go.

- **One owner.** `writer.drawing(node, how)` holds one state per node (`src/dom/drawing.ts`), so drawing ahead and
  letting go cannot disagree.
- **Nothing changes by default.** In Chromium a sheet at opacity 0 holds no memory unless it has
  `will-change: opacity`, so hiding at opacity 0 frees nothing for most pages. Hiding what is off screen does free it,
  but takes links and text out of the tab order and screen readers, and a wrapper's box does not say where its
  content is. So the page asks for it per node (`"near"`).
- **What covers what** stays the page's to say: the writer cannot know that a layer is opaque.

| # | Invariant | Owner | Test |
| --- | --- | --- | --- |
| E111 | A node's drawing is what the page last set, and `auto` until then. `ahead` holds its drawing at opacity 0 and changes no pixel; `none` lets go of all a group holds; detach and dispose clear it. | `dom` (`drawing.ts`) | `drawing-browser.test.ts` |
| E112 | A `near` node is hidden only while its own box is more than half a view off screen, also beside a clipping stage. | `dom` (`drawing.ts`) | `drawing-browser.test.ts` |

Status:

- [x] Built. On the gorengan site at phone size, in Chromium on a PC, the drawings held with the Bungkus panel open
  went from 60 MB to 19 MB, and at 56 MB of drawing memory the panel is whole instead of cut off.

## Built and proposed (from the Flutter port)

### D65: cutting a removal short, and stopping a lane

In `src/core/engine.ts`, `remove` returns early while `state.removeAt` is set, so a second `remove` during an exit
waits for the first exit to end. A `Run` has `stop()`, but an element has no call that stops the runs on a lane whose
handles the caller did not keep.

- **Case for.** In the shop, a second theme melt while the first plays must cut the first short. The Dart port added
  `remove({ now: true })`, which drops the running exit and removes at once, and `element.stop({ lane })`, which stops
  every run on the lane and keeps the pose they reached.
- **Case against.** A caller can keep its `Run` handles, and can wait for an exit to end.
- **Trigger.** A brief that removes or restarts an element while its exit plays.

Status:

- [x] `remove({ now: true })` and `element.stop({ lane })`, with tests that fail without them (`E95`, `E96`).

### D66: a `loop` that holds, and `oscillate` from rest

In `src/moves/periodic.ts`, `loop` throws a `RangeError` when its move returns `null` before `ms`, so a move shorter
than its period (a streak, then a pause) needs a final hold keyframe at `ms`. `oscillate` with a non-zero `phase`
starts at that share of its swing, a jump from the start pose on the first frame.

- **Case for.** In the Dart port, `loop` holds the move's last pose until the next round (it finds the last time the
  move gives a pose by bisection), and `oscillate` blends its phase in over the first quarter period (`fromRest`,
  default on; off keeps today's jump). The shop's sleigh and shooting star dropped their hold workarounds.
- **Case against.** Both change documented behavior: tests that use `loop` as a move that throws need another one,
  and a page that wants the phase jump sets `fromRest: false`.
- **Trigger.** The next brief that loops a move shorter than its period or starts a swing with a phase.

Status:

- [x] `loop` holds and `oscillate` takes `fromRest`, with `engine.md` (Moves) rewritten by `npm run reference`
  (`E97`, `E98`). A phase of 0 swings as before.

### D67: `place` of where a node is drawn

In `src/dom/layout.ts`, `place` reads `getBoundingClientRect` with the inline `transform`s removed, so it gives the
layout box. A flyer aimed at a node that gerak has scaled or moved lands on its layout box, not where it shows.

- **Case for.** The Dart port added `place(node, { drawn: true })`, which counts the node's own pose, and the shop's
  header aim dropped its own scale arithmetic. In the DOM it is the same read without `withoutInlineTransforms`.
- **Case against.** A caller can read `getBoundingClientRect` itself.
- **Trigger.** A brief that aims a flyer at a node gerak has moved.

Status:

- [x] `place(node, origin?, { drawn })`, with a browser test on a scaled node (`E99`).

### D68: naming what else animates a node

In `src/dom/index.ts`, `readDom` reports "its transform is X, written Y" without saying what else wrote it. The Dart
scene check names the widget that animates the node besides gerak.

- **Case for.** `getAnimations()` on the node and its ancestors names a CSS transition by its property and a CSS
  animation by its `animationName`, which tells an agent which rule to remove.
- **Case against.** A stylesheet `!important` rule or another script writing the style has no animation to name, so
  the finding stays as it is for those.
- **Trigger.** A `drawnDiffers` finding an agent could not place from the page's CSS.

Status:

- [ ] `readDom` adds the running animations' names to `differs`, with a browser test.

## Build next (kite plan)

Each item below keeps its case and evidence; [kite-plan.md](kite-plan.md) holds the decisions, invariants and tests.

### D45: stepping a move on a frame grid

The reel draws its figure on 8 fps and the kite's tail on 12 while the camera moves on every frame. It wraps moves in
a 4-line `stepped(move, fps)` that asks the inner move at `start.at + t` rounded down to a global grid.

- **Case for.** Stepped layers are how hand-drawn and print-styled animation reads; any 2D film meets it. The
  combinator keeps every promise (60/30 fps parity is clean).
- **Case against.** It is 4 lines a page can write; `limits[name].steps` already covers the check side.
- **Catch found.** A stepped bob on an otherwise still element reads as position jumps, and naming `y` in `steps`
  hides that element's real jumps too.
- **Trigger.** A second film or page that steps a layer.

Status:

- [x] Built in [kite-plan.md](kite-plan.md): `stepped` in `gerak/moves`, and the check reading the grid from the run.

### D46: a canvas scene with a camera

`createCanvasWriter` draws each node at its own transform from the canvas's top left, so a scene with a camera,
cached layers and offscreen passes cannot use it. A 5-line custom writer (`write` keeps poses by name, `flush` draws
the frame from all of them) did the whole reel, with every pose still checked.

- **Case for.** The pattern is not documented, and the next canvas film reaches for `createCanvasWriter` first.
- **Case against.** It is 5 lines over the documented `Writer` interface.
- **Trigger.** None needed for the docs; a `createSceneWriter(draw)` export on a second such film.

Status:

- [x] `engine.md` states the pattern (Particles, "When a particle is the wrong tool").

### D47: `keyframes` eases each stop from rest

Each segment's ease runs from its own stop to the next, so a stop in the middle of a continuous move stops and
restarts its speed. The reel works around it with one segment per run and `springTo` hand-offs.

- **Case for.** A camera through several points is a common need; a smooth (C1) option through the stops saves the
  workaround.
- **Case against.** Hand-offs between runs are gerak's own model, and they work.
- **Trigger.** A second motion that needs speed carried through a stop.
- **Met** (kite reel revision 1, 2026-12-05): the camera's zoom through four points needed it; the reel wrote a
  monotone cubic as a custom `ease` (about 15 lines). Also met there: overlapping fades on one element cannot share
  one `keyframes` run; one run per property is the answer, worth a line in engine.md.

Status:

- [x] `engine.md` (Moves, `keyframes`) says each stop's ease starts from rest.
- [x] Built in [kite-plan.md](kite-plan.md): `keyframes` with `smooth: true`.

### D48: a timed reel's module check

With `probe` steps in a reel's script, the slow pass waits for rest before each step, so later steps land at other
scene times and `settledOff` reports elements that are fine. One `call` and `settle` past the film's length is clean.

- **Trigger.** None needed for the docs.

Status:

- [x] The `gerak-check` skill gives the reel recipe.

### D49: a derived node

The kite string joins the girl's hand (out of her rig) to the kite's tow point; its ends are drawn outside the
poses, so `check` cannot see them. `derive([a, b], (pa, pb) => pose)`, evaluated after its inputs each tick, would
make it a node.

- **Case against.** With D9 the hand becomes a node and most of this goes.
- **Trigger.** Decided with D9.

Status:

- [x] Built in [kite-plan.md](kite-plan.md), before the rig, which makes its joints from it.

### D50: `render --loop` with a looping timeline

With `createTimeline({ loop: true })` the frame at `ms` is scene time 0, so `--loop`'s byte check of frame 0
against the last frame passes by construction. The seam that matters is the last frame before `ms` against frame 0.

- **Trigger.** None needed to document it; a pose comparison across the seam on a second looping reel.

Status:

- [x] Built in [kite-plan.md](kite-plan.md): poses compared across the seam, and `engine.md` says so.

### D51: page tools on a canvas-heavy page

The reel's page builds 29 full-sheet 2D canvases at load. Under `render` (software canvas) that took over 10 s and
the render stopped at frame 0; `ready()` gives up after 15 s, so it cannot cover it. The page's fix: one blur
instead of one per stroke, and blocks built in steps that yield. Also, `npm i -D playwright-core`, as the tools'
message says, installed a version with no browser on the machine.

- **Trigger.** None needed for the docs.

Status:

- [x] `engine.md` says the page tools draw 2D canvas in software too; the missing-tool message names the browser.

### D52: crossings on any value, for a checkable scroll module (kite reel step 8, 2026-12-05)

The reel's scroll page keeps its motion in a module for `gerak check`, so the module owns the scroll value
(`engine.value`) and the page calls a `scroll(share)` input. `scrollValue` makes its own value in the page, so it
cannot feed the module, and `scroll.cross` exists only on it. The page wrote the share itself (about 3 lines) and
the module wrote its own crossing loop (about 8 lines: points passed forward start clock runs, passed back release
their lane).

- **Case for.** The module pattern and the scroll helpers are both documented and do not meet; every checked scroll
  page writes this. `value.cross(at, fn)` on any engine value, or `scrollValue(engine, { value })` that sets a value
  the module made, closes it.
- **Case against.** It is about 11 lines.
- **Trigger.** A second checked scroll page.
- **Two more needs** (kite page revisions, 2026-12-06):
  - **Order.** One scroll event can pass several points at once (a fast flick, a jump). They must fire in the order
    the reader passes them: ascending going forward, descending going back. `scrollValue` fires its crossings in the
    order they were added, so a page that adds them out of order gets a reveal and its undo in the wrong order. The
    kite page reverses its list when scrolling up.
  - **On a smoothed value.** With `engine.smooth(scroll)` the picture lands about 0.7 s after the scrollbar stops. A
    reveal fired on the raw scroll starts while the frame is still gliding in; fired on the smoothed value, it starts
    as the frame lands. A smoothed value moves with no `set`, so its crossings are found per tick.

Status:

- [x] Built in [kite-plan.md](kite-plan.md).

### D53: an intended cut (kite reel step 8, 2026-12-05)

"Read again" snaps the scroll to the top under a full-screen picture: the frames jump 800 px where no one sees them.
The check flags it, as it must from poses alone; the only answer was naming `y` in `limits[name].steps`, which also
hides any real jump of those frames.

- **Case for.** Cuts under a cover (a page reset, a film cut, a swap behind a wipe) are deliberate, and the check
  could be told at the call: `run(..., { cut: true })`, or a `cut(element)` call the check reads as a non-jump at that
  time only.
- **Case against.** `steps` covers it at a cost; a cover can also be made with `opacity` 0, which the check already
  honours.
- **Trigger.** A second page or film that needs a cut on an element that is not at opacity 0.

Status:

- [x] Built in [kite-plan.md](kite-plan.md), with D54 as one feature.

### D54: a smoothed value that lands at once on a deliberate move (kite reel revision, 2026-12-06)

The page smooths its scroll (`engine.smooth(scroll)`) for a Lenis-like glide. "Read again" puts the scroll back to 0
on purpose; the smoothed value springs back through the whole book (about 0.7 s) instead of landing there. It runs
under a full-window picture, so it is unseen, but every scrubbed element passes through every pose on the way, and
the check flagged the mist flicking through both page turns in a frame. The page holds the mist clear in its Read
again lane; there is no way to say "this set is a jump".

- **Case for.** Smoothed scroll plus a programmatic jump (back to top, a table of contents, an anchor link) is
  common, and D53's cut is the same need on a value instead of an element. `value.set(v, { jump: true })`, which
  its smoothed followers land on at once (speed 0), or `smooth.snap()`, closes it.
- **Case against.** A cover hides it here, and lanes can hold whatever must not pass through.
- **Trigger.** A smoothed scroll with a jump that is not under a cover (an anchor link on a visible page).

Status:

- [x] Built in [kite-plan.md](kite-plan.md), with D53 as one feature.

### D55: Lenis-like smooth scroll is `engine.smooth` (kite page revision, 2026-12-06)

The owner asked for a smooth scroll "like Lenis". On a page whose layers are all fixed and drawn from poses,
`engine.smooth(scroll, { stiffness: 90, damping: 19 })` on the scroll value is the whole effect: every scrubbed
element follows the smoothed value, and the native scrollbar and wheel stay. No library was needed. The scroll
reference names `engine.smooth`, but not as the answer to "smooth scroll", so an agent reaches for Lenis first.

- **Trigger.** None needed for the docs.

Status:

- [x] The `gerak` skill's scroll reference has the row: smooth scroll like Lenis on fixed layers is `engine.smooth`,
      with critical damping (`damping` = 2·√`stiffness`) and the case it does not cover (a page whose own content
      scrolls natively).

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
- [x] Built in [kite-plan.md](kite-plan.md), batch K3 (owner, 2026-12-06: galleries and carousels are common).

### D4: `remove` at a scene time in a timeline

`remove` had no `at`, so in a timeline's `build` it took the node out at scene time 0.

- **Case for.** A long reel with many short-lived elements keeps every one in the DOM until the end.
- **Case against.** Reels so far have tens of elements; particles, the case with hundreds, now draw on a canvas,
  where a node at opacity 0 costs nothing to draw.
- **Trigger.** A reel whose DOM size shows in a measure.

Status:

- [x] Built in [lifecycle-plan.md](lifecycle-plan.md), batch L2: `remove(..., { at })`; a timeline keeps a removed node's
  place and `timeline.dispose()` frees it.

### D36: a writer's reader stays registered for the page's life

`createDomWriter`, `createCanvasWriter` and `createThreeWriter` with `view` each registered a reader on
`globalThis`, and nothing removed it, so a page that drops a writer keeps its reader, the canvas or camera it
holds, and its reads in every `check` frame.

- **Case for.** A page that rebuilds its engine (a route change, hot reload) keeps reading the old writers.
- **Case against.** Pages so far build one engine for their life; a writer has no `dispose` to hang it on.
- **Trigger.** A page that rebuilds its engine and shows stale reads or held memory.

Status:

- [x] Built in [lifecycle-plan.md](lifecycle-plan.md), batch L1: `Writer.dispose()` frees kept places and removes the
  reader.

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

- [x] Measured on the gorengan site: always one frame.
- [x] `scroll.onChange` feeds the module in the scroll event ([timing-plan.md](timing-plan.md), T6).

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

### D60: a layer covered by another layer is judged by the motion check

The motion check plays a module with no page, so it judges an element's numbers whether or not another layer covers
it. On the gorengan site the stills fade in over 8 vh under a video canvas at full opacity, and a reverse sweep from
0.7 to 0 in 1500 ms reported their fades as opacity jumps. The site now makes those stills with
`node("coveredStill", { id })`, gives that name `{ "opacity": 1 }` in `limits`, and runs that sweep in 4500 ms.

- **Why it stays.** Only pixels tell what a viewer sees, and the motion check has none. A `limits` entry on a name
  only the covered elements carry keeps their steps out with no scroll range, and the visible elements of the same
  kind are still judged.
- **Design if built (option A).** The page check decides what is seen:
  - A jump is known only after its pass (the rule reads the step after it), and the page cannot go back, so a second
    tab replays the pass on virtual time to the jump's two frames, and checks that it draws the node's box as the
    pass did.
  - At each of those frames it takes a screenshot, hides the node (`transition: none !important`, then
    `opacity: 0 !important`), takes another and restores the node. Only those two are compared: a restored node is
    not pixel exact (up to 2 levels on it).
  - The whole frame is compared, not the box, since a drop shadow draws outside it. No change in either frame moves
    the jump to `info`; a cover at 0.95 opacity still changes pixels, so that jump stays a finding.
  - The cover is named by the element just above the node in `elementsFromPoint` at its box's centre; the topmost
    entry can be a transparent wrapper.
  - The page check also judges the opacity steps of followed nodes, confirmed the same way, and a motion script can
    leave an element to the page check by name.
  - Only a pass with a jump replays, so a clean page costs nothing more.
- **Trigger.** A second project whose finding comes from a layer covered at full opacity; option A is built then.

Status:

- [x] `engine.md` (Checking the motion) states it, with a `limits` name for the covered elements.
- [ ] Option A, built when the trigger is met.

## Out

### D9: rigs and IK

- **Case against.** motion5 carried a rig package; no brief so far (jar, reel, showcase, cookie) moves a skeleton.
- **Trigger.** A brief with a character or an arm that reaches.
- **Met once.** The reef site's octopus: pure FABRIK solved from rest each frame, a bone orienter and a `RigNode`
  writer routed beside `createThreeWriter` (193 lines), and a spine bent along a path by sampling `along` at `t + lead`
  and `t - lag` (35 lines). It replays the same over 558 frames, so a site-side rig keeps `gerak`'s promises.
  Stays *Out* until a second brief needs a rig (owner, 2026-12-04); the shared-renderer piece is D27.
- **Met a second time** (kite reel, 2026-12-05, for the owner to decide). A 2D girl whose arm lets out a kite
  string: a hand-written forward chain (hip, lean, shoulder, elbow, hand) in the drawing code, five pose keys driving
  it. The hand is where the string starts, an IK target by nature, and is outside the poses (D49).
- **Shape when built** (owner, 2026-12-04): an add-on entry point, `gerak/rig`, the way `gerak/three` is one; it costs
  nothing unless imported and needs no registration. A rig keeps the promises: solved from rest each frame, it seeks
  and replays.

Status:

- [x] `engine.md` says rigs are not covered.
- [x] Decided: one rig (the octopus) is not enough; built on the second.
- [x] Built in [kite-plan.md](kite-plan.md) (owner, 2026-12-06), with D49; `engine.md` then says what `gerak/rig`
      covers.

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

### D13: a removed element's entry waits in the start-time queue

An element removed before its scheduled start keeps its entry until the clock passes that time and a call is made.

- **Case for.** The entry holds the element's state in memory.
- **Case against.** Only elements scheduled ahead and removed early have one, and each leaves at its time.
- **Trigger.** A page that schedules many elements far ahead and removes them early.

Status:

- [x] Fixed in [lifecycle-plan.md](lifecycle-plan.md), batch L2: detaching an element drops its start-queue entries.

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
- **Met** (gorengan site, 2026-12-14, after `E60`): to learn why a drop seemed to start late, the agent added a debug
  line to its module and wrote a separate Node test of `release` followed by `run`. The cause was slow frames in a
  hidden browser pane, not `gerak`.

Status:

- [x] Built in [gorengan-plan.md](gorengan-plan.md) G4 as `element.runs()` (`E94`).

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

