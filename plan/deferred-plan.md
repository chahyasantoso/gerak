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
| D38 | A time value that pauses and resumes with its elapsed time kept | `engine.md` (Values, `pausableTime`, `pauseWhenHidden`) | Built ([timing-plan.md](timing-plan.md), T4) |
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
| D68 | A `drawnDiffers` finding does not name the CSS transition or animation behind it | `engine.md` (Checking a page, `differs`) | Built ([timing-plan.md](timing-plan.md), T3) |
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
| D83 | `createThreeWriter` pulls unused Three.js object classes via `instanceof` in `ownBox()` | `engine.md` (3D, View); `gerak` skill (3d reference) | Built ([boot-plan.md](boot-plan.md), `E124`) |
| D84 | Late-registered writers and dynamic `custom` keys for code-split pages | `engine.md` (Pose, 3D); `gerak` skill (3d, start references) | Built ([boot-plan.md](boot-plan.md), `E125`) |
| D85 | `createThreeWriter` clones mesh materials on `opacity: 1` | `engine.md` (3D, Opacity); `gerak` skill (3d reference) | Built ([boot-plan.md](boot-plan.md), `E126`) |
| D86 | `writer.drawing(node, "none")` frees GPU layers (`visibility: hidden`) but still downloads off-screen assets | `engine.md` (Pose, On a phone); `gerak` skill (phone reference) | Built ([boot-plan.md](boot-plan.md), `E128`) |
| D87 | Startup / boot-budget audit in `gerak check` (boot long tasks, initial payload, LCP delay, non-composited overlays) | `engine.md` (Checking a page); `gerak-check` skill | Built ([boot-plan.md](boot-plan.md), `E127`) |
| D88 | First-frame and WebGL boot-budget guidance in `skills/gerak` (`phone.md` and `3d.md`) | `engine.md` (On a phone); `gerak` skill (phone, 3d references) | Built ([boot-plan.md](boot-plan.md), `E128`) |
| D89 | The boot-budget guidance says to simplify 3D before it says to load it later | `engine.md` (On a phone); `gerak` skill (3d, phone references) | Built ([first-input-plan.md](first-input-plan.md)) |
| D90 | A recipe for a picture that stands in for live 3D and is swapped for it | `gerak` skill (3d reference, a whole example) | Built ([first-input-plan.md](first-input-plan.md), `E134`, `E135`) |
| D91 | A see-through shadow is drawn over its own opaque object, and changes sides when a fade starts | `engine.md` (3D, Opacity); `gerak` skill (3d reference) | Built ([first-input-plan.md](first-input-plan.md), `E133`) |
| D92 | `gerak check` does not measure the first input, where a two-stage page puts its work | `engine.md` (Checking a page); `gerak-check` skill | Built ([first-input-plan.md](first-input-plan.md), `E132`) |
| D93 | Lanes mix a 3D node's turn number by number, not as one turn | plan only | Proposed |
| D94 | A skinned model's skeleton, its bones turned about the model's axes | `engine.md` (Rigs: 3D is not covered) | Proposed |
| D95 | A clip from a GLB file as a move | plan only | Proposed |
| D96 | 3D joint chains and IK with a bend direction and limits | `engine.md` (Rigs: 3D is not covered) | Proposed |
| D97 | Morph targets by name on `createThreeWriter` | `engine.md` (3D, Custom keys: one function per name) | Proposed |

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

## From the DDC / RODA site

D83–D88 come from optimizing the DDC / RODA photo-story site (`C:\Data\dev\ddc`, branch `perf/pagespeed-optimization`,
2026-12-28): a 10-scene scroll site built on `gerak`, `gerak/dom` and `gerak/three` with Astro, paper props, a 3D wheel
and dishes, 48 curved 3D photo cards and a flying-sheet album. Before the pass, PageSpeed Insights scored **37 Mobile**
(**47 Desktop**) with `11.4 s` LCP, `7,080 ms` TBT (`4,381 ms` longest boot task), `7.9 s` Speed Index and `3,548 KiB`
initial transfer, even though FCP (`0.9 s`), CLS (`0`), Accessibility (`100`), Best Practices (`100`) and SEO (`100`)
were already green. After splitting boot into two stages, trimming WebGL shaders/geometry, pausing `#gl` across
per-object shader compiles and warming off-screen acts ahead of scroll, PageSpeed Insights rose to **94 Mobile**
(**93 Desktop**): `2.3 s` LCP (`0.6 s` Desktop), `210 ms` TBT (`200 ms` Desktop, `193 ms` worst task), `2.6 s` Speed
Index and `262 KiB` initial transfer (`0` WebPs, `0` Cloudinary fetches at `v = 0`). The items below capture what
`gerak` itself made harder, hid, or could prevent for future sites.

D89–D92 come from the site's second pass (branch `perf/mobile-95`, 2026-12-28). The live site still scored about 91
Mobile. Moving all of Three.js behind the first input, with a picture of the wheel in its place, took the opening
script from `189 KiB` to about `34 KiB` and the score to **100** on Mobile and Desktop (`1.8 s` Mobile LCP, `0 ms` TBT).
The wheel that the first pass had simplified then looked worse than its own picture, so the full one came back, and
Lighthouse still gave 100. The site bundles a `gerak` from before D84, so it adds its Three.js writer through a
delegating wrapper by hand: a second case for `createWriterRouter`.

## From the character studio

D93–D97 come from the Playlift character studio (`C:\Data\dev\playlift\chara`, 2027-01-02): a Three.js page with one
skinned man of 128 joints, 15 clips from a GLB file, and a face of morph targets. The face is about to run on `gerak`
(expressions, speech and blinking in lanes of their own) and needs no change to it. The body stays on Three.js'
`AnimationMixer`, so body and face cannot share one timeline that seeks. These items are what would let the body move
over. They were read from the code of both; nothing was built with them yet.

motion5 had most of it. Copy from there what an item names, each piece with its tests.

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

- [x] Built in [timing-plan.md](timing-plan.md) (T3, `E107`): `readDom` adds the running animations' names to `differs`, with a browser test.

## Built (from the DDC / RODA site)

### D83: `createThreeWriter` pulls unused Three.js object classes via `instanceof`

In `src/three/writer.ts` (`ownBox`), the Three.js inspection reader imports `InstancedMesh`, `SkinnedMesh`, `Line`,
`Points` and `Sprite` from `three` solely to test `node instanceof ...`. Even on a page that removes `InstancedMesh`
and uses only plain `Mesh` objects in its initial chunk, Rollup/Vite cannot tree-shake those five classes out of
`gerak/three`'s consumer bundle.

- **Case for.** Three.js defines boolean prototype flags (`isInstancedMesh`, `isSkinnedMesh`, `isMesh`, `isPoints`,
  `isLine`, `isSprite`) specifically so libraries can identify object types without importing constructors. Switching
  `ownBox` to typed guard helpers over those flags drops unused Three.js classes from production Stage 1 bundles with
  zero behavior change. (In `ddc`, Lighthouse still reported ~75 KiB of unused JS in `main.js` after splitting Stage 2
  and `album` out.)
- **Case against.** Duck-typing requires small type-guard helpers instead of `instanceof` so `no any` and strict types
  still hold; the exact byte saving varies by Three.js version and what else the page imports.
- **Trigger.** Confirmed by the owner, or the next bundle-size / Three.js tree-shaking pass.
- **Owner & test sketch.** Single owner: `src/three/writer.ts`. Add a unit test covering `ownBox` for plain `Mesh`,
  `InstancedMesh`, `SkinnedMesh`, `Points`, `Line`, `Sprite`, and a bundle/import check verifying `src/three/writer.ts`
  does not runtime-import `InstancedMesh`, `SkinnedMesh`, `Line`, `Points` or `Sprite`.

Status:

- [x] Replace `instanceof` checks in `ownBox` with Three.js `is*` type guards, with unit and import/bundle checks.

### D84: late-registered writers and dynamic `custom` keys for code-split pages

`gerak`'s *"never a second engine"* rule (`skills/gerak/references/start.md`) previously forced a page to wire every
writer and custom pose key before the first frame:

1. `createThreeWriter` (`src/three/writer.ts`) snapshots `const customNames = Object.keys(options.custom)` once at
   creation time (and `createDomWriter` in `src/dom/index.ts` similarly takes a fixed `options.custom`).
2. `createCanvasWriter` (`src/dom/canvas.ts`) requires its `draw` callback upfront, and `routeWriters`
   (`src/dom/index.ts`) is a static binary tree.

On `ddc`, splitting the 3D card gallery (`cards.ts`) and the flying-sheet album (`album/sheet.ts`) out of Stage 1
required `world.ts` to declare all six card custom keys (`bend`, `axis`, `shown`, `large`, `stands`, `level`) as manual
delegate stubs upfront and wrap `createCanvasWriter`'s `draw` in a mutable no-op callback (`setCardKeys`,
`setAirborne`). A page that wanted Stage 1 to boot pure DOM (~10 KiB) and attach `gerak/three` lazily after first
paint cannot plug a Three.js writer into an existing engine cleanly at all.

- **Case for.** Lets multi-stage / code-split pages keep one engine without leaking Stage 2 stubs or static imports into
  Stage 1:
  - A dynamic writer router (e.g., `createWriterRouter()` with `.add(is, writer)` forwarding `write`, `detach`, `cut`,
    `flush`, `dispose`, including flushing/disposing newly added writers cleanly).
  - Mutable custom-key registration on `createThreeWriter` and `createDomWriter` (e.g., `writer.addCustom(name, fn)` or
    `writer.custom(map)`) so Stage 2 chunks register their own shader uniform / style writers when they load.
- **Case against.** A static router and fixed options keep writer dispatch simple and predictable, and a site can write
  a 10-line delegating wrapper as `ddc` did. Late registration also has to define what happens if a pose carries a key
  before its custom writer is registered (ignore until registered, or throw) and how `detach`/`dispose` clean up added
  writers.
- **Trigger.** Confirmed by the owner, or a second code-split page that loads Three.js or a canvas feature after first
  paint.
- **Owner & test sketch.** Single owners: `src/dom/index.ts` (router + DOM custom keys) and `src/three/writer.ts`
  (Three.js custom keys). Invariant: a writer or custom key added after engine creation handles subsequent writes,
  flushes, cuts and disposes identically to one passed at creation, with no duplicate flush/dispose.

Status:

- [x] Decide API (`createWriterRouter` / `addCustom`), write invariant and tests, and document in `engine.md` and
  `skills/gerak`.

### D85: `createThreeWriter` clones mesh materials on `opacity: 1`

In `src/three/writer.ts`, whenever a pose carries a finite `opacity` key — even `opacity: 1` — `write` traverses all
child meshes (`collectMeshes`) and runs `captureMesh(mesh)`, which calls `material.clone()` and replaces
`mesh.material` with the clone.

- **Case for.** Hit two real issues in `ddc`:
  1. **Silent stale-material trap with lazy textures:** `round.ts` created 3D dishes with a `1x1` placeholder texture
     and loaded real photos asynchronously. Because `gerak` had already swapped `mesh.material` with a clone at
     `opacity: 1`, updating `templateMaterial.map = tex` did nothing on live meshes; `round.ts` had to track every cloned
     mesh and mutate each live `mesh.material` directly.
  2. **Unnecessary boot work:** Cloning materials for objects that start opaque (`opacity: 1`) allocates extra
     `Material` instances and breaks material sharing even when an object never fades.
  Deferring `captureMesh` until `u < 1` (and releasing back to `record.original` once `opacity` returns to `1`, or
  keeping clones only while fading) avoids both costs.
- **Case against.** Releasing and re-cloning on repeated fades across `1` could churn materials if an object flickers
  between `1` and `0.99`; if only initial capture is deferred until `u < 1` (leaving opaque objects untouched until
  their first fade), repeated fades keep their single clone with zero churn while never-faded or not-yet-faded objects
  keep their original shared materials.
- **Trigger.** Confirmed by the owner, or any Three.js page that swaps textures/uniforms on shared materials after
  first write.
- **Owner & test sketch.** Single owner: `src/three/writer.ts`. Invariant: writing `opacity: 1` (or omitting `opacity`)
  never clones or replaces a mesh's `material`; cloning happens only when effective opacity is `< 1`, and `dispose()` /
  `detach()` still restore originals cleanly. Add a unit test in `test/three/writer.test.ts` checking strict material
  identity (`mesh.material === original`) after writing `{ opacity: 1 }`, then verifying isolation once `{ opacity: 0.5 }`
  is written.

Status:

- [x] Defer `captureMesh` in `src/three/writer.ts` until `opacity < 1`, with unit tests in `test/three/writer.test.ts`.

### D86: `writer.drawing(node, "none")` frees GPU layers but still fetches off-screen assets

`writer.drawing(node, "none")` (`src/dom/drawing.ts`) hides a node by setting `node.style.visibility = "hidden"`. That
releases GPU compositor textures on phones (D73), **but browsers still eagerly download and decode every `<img src>`
and every CSS `background-image: url(...)` / `mask: url(...)` inside `visibility: hidden` subtrees**.

- **Case for.** On `ddc`, all 10 scenes were mounted inside acts with `writer.drawing(node, "none")` at `v = 0`, yet the
  browser still downloaded ~692 KiB of off-screen `/roda/*.webp` props and CSS backgrounds (`tebing.webp` 142 KiB,
  `payung.webp` 105 KiB, etc.) during initial page load. `skills/gerak/references/phone.md` previously recommended
  `writer.drawing(section, "none")` for off-screen sections without warning about network/decode cost.
  1. **Docs (high value, low cost):** State clearly in `docs/engine.md` (`writer.drawing`) and
     `skills/gerak/references/phone.md` that `"none"` frees GPU drawing memory only, not network downloads — off-screen
     sections still need `data-src` / `[data-warm]` (or `display: none` / lazy mounting) to stop eager fetches.
  2. **API question (evaluate carefully):** Per the reef-site decision above, asset loading itself is the site's job,
     and switching `"none"` to `display: none` would break `getBoundingClientRect` / `place` and `"near"` observers. If
     a helper is ever warranted, keep it separate from `drawing` (or document the 3-state `"cold" | "warm" | "on"` act
     pattern in `phone.md`).
- **Case against.** Changing `drawing("none")` from `visibility: hidden` to `display: none` or `content-visibility:
  hidden` risks breaking layout reads (`readDom`, `place`) and `IntersectionObserver` boxes; documentation + a clean
  pattern may be enough without growing the runtime API.
- **Trigger.** Confirmed by the owner (docs update can land immediately; any runtime helper waits for a second
  multi-section page needing the same warm-ahead lifecycle).

Status:

- [x] Document the `visibility: hidden` network-fetch caveat in `docs/engine.md` and `skills/gerak/references/phone.md`.
- [x] Decided: warm-ahead asset loading stays a documented pattern (`data-src` / `[data-warm]`), not a runtime helper.

### D87: startup / boot-budget audit in `gerak check`

`gerak check` (`src/tools/page.ts`, `src/tools/stall.ts`, `src/tools/frames.ts`) checks motion quality during scripts
(jumps, overlaps, settled positions, drawn differs, renderer stalls, and `--real --diagnostics` scroll frame costs), but
it does not audit **initial page load before the first interaction**.

- **Case for.** `ddc` was clean on motion behavior while scoring **37 Mobile / 47 Desktop** on PageSpeed Insights
  because of boot-time problems that a short startup probe would have flagged immediately:
  - A `4,381 ms` boot long task (`7,080 ms` total TBT from synchronous `PMREMGenerator`/`RoomEnvironment` and upfront
    shader compiles across all 10 scenes).
  - `3,548 KiB` transferred before the first scroll (48 photo thumbnails + 7 full dish photos + 30+ off-screen props).
  - `6,860 ms` LCP element render delay behind the loading overlay.
  - Two non-composited CSS animations animating `visibility` on `#start`.
  In `gerak check --real` (or a dedicated `--boot` flag), installing a `PerformanceObserver` (`longtask`,
  `largest-contentful-paint`, `resource`) via `addInitScript` before navigation would report:
  1. `bootLongTasks`: count, max duration and total blocking time (> 50 ms) before the first burst.
  2. `initialTransfer`: total transfer bytes and top resource types/origins loaded before the first scroll/interaction.
  3. `lcp`: LCP time and element snippet (and whether it was delayed behind a loading screen).
  4. `nonComposited`: active animations on initial elements touching non-composited properties like `visibility`.
- **Case against.** Real-time ms measurements vary by machine and headless SwiftShader is slower than a hardware GPU,
  so boot numbers should be reported as **info / diagnostics** (or opt-in budgets in the page script, like `limits`),
  never flaky default hard failures. Also note that SwiftShader's slowness actually mirrors PageSpeed Insights
  (which also runs headless Chromium + SwiftShader), making relative regressions easy to spot locally.
- **Trigger.** Confirmed by the owner, or the next `check` / `tools` round.
- **Owner & test sketch.** Single owner: `src/tools/` (new `boot.ts` helper wired into `page.ts` under `--real
  --diagnostics` or `--boot`). Add a browser test against a fixture page with an intentional 200 ms boot stall and an
  eager off-screen image verifying both are reported.

Status:

- [x] Decide flag/output shape (`--real --diagnostics` vs `--boot`, info vs script budget), write invariant and browser
  test.

### D88: first-frame and WebGL boot-budget guidance in `skills/gerak`

`skills/gerak/references/phone.md` and `skills/gerak/references/3d.md` cover steady-state scroll smoothness (60 fps,
56 MB GPU memory, address bar, slanted swipes) well, but say nothing about **initial load (LCP and TBT)** — the exact
area where a rich `gerak` + Three.js page loses 50+ PageSpeed points.

- **Case for.** Every future agent building a `gerak` site reads `skills/gerak` via `npx gerak skills`. Recording the
  measured lessons from `ddc` (37 -> 94 Mobile, 47 -> 93 Desktop) in `phone.md` and `3d.md` prevents repeating the same
  traps:
  - **Two-stage boot (`phone.md`, `start.md`):** Mount only what is visible at `v = 0`; reveal the opening DOM text/LCP
    immediately (`show("moving")`) and dynamically `import()` later scenes, galleries and heavy overlays on first
    interaction (keeping an upfront path for `#section` deep links and non-zero restored scroll).
  - **Stage 1 WebGL shader budget (`3d.md`):** On mobile GPUs and headless SwiftShader, synchronous
    `PMREMGenerator.fromScene(new RoomEnvironment())`, `MeshPhysicalMaterial` (`clearcoat`), extra `InstancedMesh`
    shader variants and multi-light PBR loops block the main thread for 1–4+ s. Keep Stage 1 to 1–2 lightweight shared
    materials (`MeshPhongMaterial` / `MeshBasicMaterial`, merging static small repeats into one `BufferGeometry` where
    practical), 2 lights, right-sized geometry and small textures (`64x64` soft shadow, `256x256` canvas details), cap
    phone DPR around `1.5x`, defer studio env maps to Stage 2, and compile Stage 1 objects **one per animation frame**
    (`compileAsync` + `rAF` yield) behind a paused canvas while DOM LCP paints.
  - **Per-act asset warming (`phone.md`):** Explain that `writer.drawing(node, "none")` (`visibility: hidden`) does not
    stop image/CSS-background downloads; pair it with `data-src` / `[data-warm]` hydration a few screens ahead,
    `decoding="async"`, explicit `width`/`height`, and `display: none` on `aria-hidden` decorative fallbacks while the
    animated stage is active.
  - **Composited overlays and network hints (`phone.md`):** Fade loading overlays with `opacity` only +
    `pointer-events: none`, `inert` and `hidden` on `transitionend` (never transition/animate `visibility`), and inject
    `preconnect` hints lazily for third-party image hosts only used after Stage 1.
- **Case against.** Keep `skills/gerak` short and scannable so agents still read it; add concise tables/bullets rather
  than long prose, and run `test/tools/skills.test.ts` so every cited symbol name stays verified.
- **Trigger.** Confirmed by the owner (no runtime dependency; can land as a standalone docs/skills PR or alongside
  D83–D86).

Status:

- [x] Add a concise "First frame" section to `skills/gerak/references/phone.md` and a "Boot budget" section to
  `skills/gerak/references/3d.md`, verified with `npm run check`.

### D89: load 3D later before making it simpler

`skills/gerak/references/3d.md` ("Boot budget") opens with 1–2 lightweight materials, small textures and a phone pixel
ratio of about 1.5. `ddc` did all of that. It scored about 91, and its wheel lost its roundness, sharp lettering and
metal. Loading no 3D before the first input scored 100 with the full wheel.

- **Case for.** The guidance spends quality first and gives less back. The order should be: show a picture or DOM, load
  3D on the first input, and simplify only when 3D has to be in the first frame. After moving 3D to Stage 2, undo
  earlier cuts, since they no longer help the load.
- **Case against.** A page whose first frame is live 3D still needs the present list, so it stays as the second choice.
  Full materials also cost more at the first input (D92).
- **Trigger.** Confirmed by the owner. No runtime change.
- **Owner & test sketch.** `skills/gerak/references/3d.md`, "Boot budget", with "On a phone" in `docs/engine.md` kept
  in step; `test/tools/skills.test.ts` checks the cited names.

Status:

- [x] Reorder the section, and state when simplifying is right.

### D90: a picture that stands in for live 3D

A two-stage page shows a picture first and swaps it for the 3D object. `ddc` got three parts of the swap wrong before
it could not be seen: the live wheel was a simpler model than the one in the picture; the picture sat at the page's
scale while the object stood nearer to the camera (about 1.6% larger, and off centre); and the shadow was drawn in a
different order (D91).

- **Case for.** Any site that follows D89 needs this. A short recipe covers it:
  1. Render the picture from the same model, lights and tone mapping as the live object.
  2. Derive both from one pose. Place the picture through the camera with `project3d` and `lensOf`, or scale its offset
     from the screen's middle by `eye / (eye - z)`, where `z` is how far the object stands in front of the page.
  3. Load, give the environment map a frame of its own, and compile with the canvas paused. Wait for the opening move
     to end, then hide the picture and call `render()` in the same task.
  4. Keep a direct path for deep links and a restored scroll, which skip the picture.
- **Case against.** A helper would have to know the page's scale, its loading and its opening move, so this is
  guidance and not an API. `lensOf` comes from `gerak/three`, so importing it in Stage 1 may bring Three.js with it;
  the plain formula does not.
- **Trigger.** Confirmed by the owner, together with D89.
- **Found while building.** `lensOf` alone bundles to about 249 KB minified, `project3d` to 1.1 KB, so the lens is plain
  numbers. A picture box of 69.5 px is drawn as 70, about 0.3 px off the live object; whole px with a pose `scale` is
  within 0.02 px.

Status:

- [x] Write the recipe, with the smallest working example.

### D91: a see-through shadow over its own object

Three.js draws opaque objects first and see-through ones after them, and `renderOrder` sorts only within each group.
A shadow plane with `transparent: true`, `depthTest: false` and `renderOrder: -1` is therefore drawn over an opaque
object, not under it. On `ddc` it tinted the wheel and the dishes brown from the start, and nobody saw it until the
wheel stood next to its own picture.

`createThreeWriter` makes this visible as a jump: it sets a material's `transparent` to `captured || u < 1`, so an
object that starts to fade moves into the see-through group and is then drawn after its shadow. The shadow goes
from over the object to under it in one frame, and back when the fade ends. Reproduced: a green disc's middle reads
`0,128,0` at opacity `1`, `0,255,0` at `0.999` and `0,128,0` at `1` again.

- **Case for.** Soft shadow planes are common, and `gerak check` cannot see a change of draw order. `ddc` fixed its
  own by counting the shadow as opaque: `transparent: false` with `CustomBlending`, whose default factors are the usual
  ones, plus `blendSrcAlpha: OneFactor` and `blendDstAlpha: OneMinusSrcAlphaFactor`.
- **Case against.** The draw order belongs to Three.js and the page. Keeping every faded object see-through at
  `opacity: 1` would give up the saving of D85 and cause sorting faults of its own, so a note is likely enough.
- **Trigger.** Confirmed by the owner. Reproduce the jump before changing the writer.
- **Owner & test sketch.** Note in `skills/gerak/references/3d.md`, and "3D", Opacity in `docs/engine.md`; any code in
  `src/three/writer.ts`. Browser test: an opaque disc over such a shadow, reading a pixel at the disc's middle at
  opacity `1`, `0.999` and `1` again; the shadow must not change sides.

Status:

- [x] Reproduce, or rule out, the jump when a fade starts.
- [x] Add the note with the material settings above.

### D92: the cost of the first input

`diagnostics.real.boot` (D87) covers navigation through load. Lighthouse also stops before any input. A page that
follows D89 moves its heavy work to the first input, where neither sees it: `ddc` scores 100 and still has one task of
about 0.8 s after the first touch (Chrome with an Intel Iris Xe, 412 x 780, measured from the touch; 0.4–0.7 s with the
simplified wheel).

- **Case for.** The score rewards moving work without showing where it went. A second probe would report long tasks
  (count, longest, total over 50 ms) and bytes from the first input until the page is quiet, and could save a
  screenshot before the input and after the swap, so a visible change is easy to spot.
- **Case against.** Times vary by machine and by a warm or cold shader cache: the same `ddc` page gave 0.4 s and 0.7 s
  in two runs. Report it as information, like `real.boot`, and never fail on it by default. Comparing the screenshots
  automatically would flag pages that are meant to change on the first input.
- **Trigger.** Confirmed by the owner, or the next `check` / `tools` round.
- **Owner & test sketch.** `src/tools/`, beside the boot probe, as `diagnostics.real.firstInput`. Browser test: a
  fixture that blocks for 200 ms on its first `pointerdown` is reported there and not in `real.boot`.

Status:

- [x] Decide the output's shape (`{ quiet, longTasks, transfer }`), and whether screenshots belong in it (no: they change
  the times).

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

- [x] Built in [timing-plan.md](timing-plan.md) (T4, `E108`, `E109`): `engine.pausableTime` and `pauseWhenHidden`.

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

### D93: a 3D node's turn mixes as one turn

`rotate`, `rotateX` and `rotateY` are three numbers to the engine: a `replace` lane blends each by itself and an `add`
lane adds each. For one axis that is right. For a shoulder that turns about two or three, the mix passes through turns
that lie on neither side, and it can go the long way round.

- **Case for.** Every blend between two body poses needs it: a fade from one clip to the next, a wave over a squat, a
  lane that is released. D94 and D95 are of little use without it.
- **Case against.** The engine would know that three keys belong together, where today every key stands alone. Springs
  and carried speed work per number, and a turn has no such speed.
- **From motion5.** `packages/core/src/geometry/rotation3d.ts` (Z-X-Y Euler to quaternion and back, `slerpQuaternion`
  by the short arc) and `packages/core/src/blend/mix3d.ts` (`mixPose3d`), with `rotation3d.test.ts`. The order is the
  same as `EULER_ORDER_3D`. `src/tools/turn.ts` already has a part of it for `check`.
- **Shape to decide.** Whether the lanes of a 3D element mix turns this way by themselves, which changes what pages
  draw now, or only where an element asks for it. A `replace` lane takes the short arc by its weight; an `add` lane
  multiplies its turn into what is below.
- **Trigger.** The studio's body, or any second page that blends two poses of a 3D node turned about more than one axis.

Status:

- [ ] Decided by the owner.

### D94: a skinned model's skeleton

`createThreeWriter` can turn a bone, since a bone is an `Object3D`, but about the bone's own axes. Exporters roll those
differently, so `rotateX: -14` nods the head of one model and tilts another's. A page also makes one element per bone.

- **Case for.** A pose written for one model works on the next, and a skeleton is one thing to the page.
- **Case against.** It is an adapter for one kind of model. A single bone can be moved today.
- **From motion5.** `packages/rig-three/src/skeleton.ts`: `captureSkeleton` (names, parents first, the rest of each
  bone), `applyBones` (each turn about the model's axes at rest, carried by the parents; bones left out return to
  rest) and `attach` (a thing held in a hand), with `skeleton.test.ts`. Decisions: motion5's ADR-182 and ADR-141.
- **In Dart.** `rigSkeleton` in `gerak_scene` lays the 2D rig onto a model's joints, each turned about one axis.
- **Trigger.** The studio's body.

Status:

- [ ] Decided by the owner.

### D95: a clip as a move

A GLB file's clip (a squat, a wave) is a set of tracks over time, which is what a move is. As a move it would start, be
sought, repeat with `loop`, and lie in a lane with a weight beside other moves.

- **Case for.** Body, face and voice play in one timeline, `render` draws the same frames each time, and the same clip
  runs in Flutter. `AnimationMixer` and flutter_scene's `AnimationClip` each keep a clock of their own.
- **Case against.** Both already play and blend clips well, and a clip of 128 joints is several hundred numbers a frame.
- **From motion5.** Nothing: it never played clips.
- **Needs** D93 and D94. Measure the cost of a frame first, with 128 joints and two clips blending.
- **Trigger.** A reel or a page that has to seek a body together with something else. The studio's speech trial shows
  whether it does.

Status:

- [ ] Measured.
- [ ] Decided by the owner.

### D96: 3D chains and IK

`gerak/rig` solves two joints in a plane. Hands on a barbell and feet on a floor need it in space, with a side for the
elbow to bend to. The studio does this by hand (`setWide` in its `man.js`).

- **Case for.** Every figure that holds or stands on something needs it. `kite-plan.md` left 3D to a later plan.
- **Case against.** motion5's solver is about 3,200 lines with its chains. Two joints with a bend direction cover the
  studio.
- **From motion5.** First only the closed form for two bones (`solveTwoBone3d` with a pole, `ik/solve3d/analytic.ts`).
  Later, when a brief has longer chains: `chain3d.ts` (`chainThrough3d`, `fk3d`, `ik3d`, `bonesOf3d`), the limits in
  `ik/solve3d/constraint.ts` (hinge, cone, swing and twist) and FABRIK, with `chain3d.test.ts`.
- **Promise.** Solved from rest each frame, as `gerak/rig` is, so it seeks and replays.
- **Needs** D94.
- **Trigger.** The studio's body, after D94.

Status:

- [ ] Decided by the owner.

### D97: morph targets by name

A custom key needs one function per name, and a face has 20 to 50 names, often on several meshes at once.

- **Case for.** One option in place of a loop that every page with a face writes.
- **Case against.** That loop is about 10 lines, and `custom` takes it today.
- **From motion5.** `packages/three/src/morph.ts`: `morphTargets(root)` sets every mesh that has the name, held between
  0 and 1, and warns once about a name no mesh has.
- **Trigger.** A second page with a face. The studio's is the first.

Status:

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

