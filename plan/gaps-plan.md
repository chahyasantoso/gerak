# Gaps: what the engine does not cover yet, and how each closes

## Goal

An agent or developer building interactive pages, motion reels, ambient looping scenes, or scrollytelling experiences with `gerak` uses this plan to see every capability the engine does not yet cover, how each closes, and in what order to build them. A gap is implemented only once this plan marks it **decided** with its invariant, single owner, and test.

## The gaps

| # | Layer | Gap | Today | How it closes | State |
| --- | --- | --- | --- | --- | --- |
| 1 | `core`, `moves` | One element follows, carries or attaches to another | A move can compute a leader's path itself, and loses it when the leader is re-aimed | `poseOf` and `follow` (spec below) | **done** |
| 2 | `core`, `moves`, `dom` | A layout change (a list reorders, a container reflows) | A pose is an offset from layout, so the element jumps to its new place | `dom`'s `relayout` measures each element's layout place around the app's DOM change and starts the `shift` move on an `add` lane by the opposite of the move; `engine.draw()` writes it before any frame paints (Batch E) | **done** |
| 3 | `dom` | Reading where an element is now | `poseOf` gives its pose; its place on the page needs the DOM | `dom`'s `place(node)`: the centre of the node's layout box in page coordinates, its own pose taken out (Batch E) | **done** |
| 4 | `moves` | Paths: a cubic Bézier, an SVG path, even speed along a curve, tangent rotation | Every page hand-writes `path.getPointAtLength()`, speed mapping, and tangent angle math | `moves` gains `path(d)` and the `along` move: arc-length sampling with optional tangent `rotate` (spec below) | **done** |
| 5 | `dom` | Non-style outputs & named DOM numbers: counters, SVG `d`, `clip-path`, colour, `z-index` | CSS variables carry numbers (`--draw`); integer `z-index`, text counters, and attribute/clip morphs need manual glue | `createDomWriter()` maps `z` to rounded `z-index`, delegates `options.custom` property writers exclusively, and `composeWriters()` composes writers | **done** |
| 6 | `dom` | SVG elements in `DomWriter`'s types | Works at runtime, but `createDomWriter()` is typed for `HTMLElement` | Type `createDomWriter<N extends DomNode = DomNode>()` where `DomNode = Element & ElementCSSInlineStyle` so HTML and SVG elements need no cast | **done** |
| 7 | `core` | A drag's release speed | A value gives the position, not the speed it was let go at | A value keeps its sets of the last 100 ms; `value.speed` reads them, and a run that takes over from a run on a value starts at that speed (Batch E) | **done** |
| 8 | separate plan | Physics between elements: collisions, springs between parts | Not covered | Its own plan, when a brief needs more than a move can give (the cookie's crumb burst is a move an agent writes) | open |
| 9 | `core`, `moves`, `dom`, `three`, `tools` | 3D: Three.js objects beside DOM elements, 3D-to-DOM slot projection, WebGL in `gerak render`; CSS 3D, rigs & IK, compositor hand-off | `engine-plan` excluded 3D; the cookie brief (a 3D jar and cookies travelling to DOM slots on scroll) cannot be built | Batch F: `scaleZ` in `core`, `project3d`/`unproject3d`/`viewSize3d` copied into `moves`, `createThreeWriter` and `lensOf` in `gerak/three`, `routeWriters` and `place(node, origin)` in `dom`, SwiftShader WebGL in the tools. A CSS 3D writer, rigs & IK and compositor hand-off wait for a brief | **done** |
| 10 | `moves` | Periodic and seamless-loop ambient moves | Hand-write trig and modulo wrapping per element (`Math.sin`, `% ms`) so `t = 0` matches `t = ms` | `moves` gains the `oscillate` move and the `loop(move, { ms })` combinator (spec below) | **done** |
| 11 | `core`, `dom` | High-frequency trails and particles (ripples, sparks, rain) | Spawning and `el.remove()` destroys DOM nodes one by one; stalls at high particle counts | A call visits only the elements it can change, and `dom`'s `createCanvasWriter` draws particles on one canvas (Batch G) | **done** |
| 12 | `tools` | Verifying a seamless loop in `gerak render` | Render `t = 0` and `t = ms` and compare hashes by hand | `gerak render --loop` / `renderPage(..., { loop: true })` asserts `frame-0` matches the final frame | **done** |
| 13 | `core`, `tools` | Scheduled lane release (`el.release(lane, { ms, at? })`) | `el.run()` accepts `{ at }`, but `el.release()` always starts at `clock.now()`, forcing `rAF` polling | Add optional `at` to `ReleaseOptions`, emit `at` in `Call`, and replay it | **done** |
| 14 | `moves` | Bidirectional / scrubbed value-driven runs | `{ time: value }` ends permanently at the first `set` returning `null`, breaking backward scroll for `easeTo` and `arc` | Keep `core`'s single `null`-ends-run rule intact; add a clamped `scrub(move, { ms })` combinator in `moves` that never returns `null` (spec below) | **done** |
| 15 | `moves` | Multi-chapter normalized choreography | Scrollytelling and multi-beat subjects hand-write `seg(u, a, b)` and `if/else` ranges per joint | Add the `keyframes` move in `moves`, its stops in the run's own time units (spec below) | **done** |
| 16 | `dom` | Scroll-progress `Value` and `prefers-reduced-motion` | Every scrolled page hand-rolls `scrollY / maxScroll`, `resize`, and `matchMedia` guards | Provide a `dom` scroll-value helper wired to container/window scroll, per-section & sticky-pin (`pinStart`/`pinEnd`) scroll ranges, scroll-threshold triggers (including reverse), and `prefers-reduced-motion` | **done** |
| 17 | `tools` | Scroll verification in `gerak check` and `gerak replay` | Check scripts only validate click `bursts`; scroll-scrubbed pages skip jump detection across scroll travel | Support `scroll` steps (`0% -> 100% -> 0%`), interleaved scroll + click + hover scripts (with post-scroll target resolution), multi-viewport `--sizes`, and real-clock frame-gap / idle-CPU checks in `gerak check` and `gerak replay` | **done** |
| 18 | `core`, `dom` | Seekable timeline, `?debug=1` scrubber, and loop without DOM teardown | `gerak` runs forward on `clock.now()`; looping reels must `el.remove()` and rebuild DOM, with no backward scrubbing | `createTimeline` in `core` rebuilds the scene's calls on a manual clock to show any scene time; `dom`'s `scrubber` drives it (Batch D) | **done** |
| 19 | packaging | Zero-build single-file browser bundle and audio/MP4 export pipeline | Bare `gerak` imports require Vite/bundler; `gerak render` stops at PNG frames without audio cue muxing | `dist/gerak.browser.js`, one ES module with every `gerak`, `gerak/moves` and `gerak/dom` export, for an import map; `docs/engine.md` states the frame files `render` writes and how `ffmpeg` reads them (Batch D) | **done** |
| 20 | `core` | Idle-loop sleep for persistent `Value`-driven runs | `moving()` returns `!ended(...)` for value runs, so non-ending scroll/scrub runs keep `rAF` spinning forever while idle | `moving()` returns `false` for value-driven runs so the loop sleeps after writing until `value.set()` wakes it | **done** |
| 21 | `core` | Frame-end `flush?()` hook on `Writer<N>` | `Writer` exposes only `write` and `detach`, forcing `ThreeWriter` / `Canvas2DWriter` to render per node or spawn a separate `rAF` loop | Add optional `flush?()` to `Writer<N>`, invoked once at tick end whenever anything was written or detached since the last flush | **done** |
| 22 | `dom`, `tools` | Async asset readiness gate (`ready()` / `window.__motionReady`) | `check`/`replay`/`render` wait only for `networkidle` and `document.fonts.ready`, racing GLB loading, shader compile, and WASM init | `dom` exports typed `ready(promise)` and `tools` awaits it before frame 0 | **done** |
| 23 | `core`, `moves` | Shared spring-smoothed input values (`scroll`, `pointer`) | `engine.value(n)` is instantaneous; sharing one spring-smoothed signal across elements needs a dummy element + `poseOf` (which value runs cannot call) | `engine.smooth(value, spring)`: a read-only value that springs after its source, a pure function of the source's sets and the time (Batch G) | **done** |
| 24 | `dom`, `moves` | DOM text splitting (`words`/`letters`) and `stagger` helper (`from: "center"`) | Kinetic headlines/wordmarks hand-split spans and compute center-out stagger offsets | `dom`'s `splitText` and `moves`' `stagger` (Batch D) | **done** |
| 25 | `core` | A move that throws | A throw inside a tick stops the loop for every element, and a throw inside `value.set` keeps the new number so every later tick throws again; `loop` and `scrub` throw on purpose when their move ends early | The engine survives a throwing move: the throw reaches the caller once, the loop keeps running for the other elements, and the value or run that threw is left in a state the next tick can compose | **done** |

## Recommended build order

Build only one gap (or small batch) at a time: move it to **decided** with its invariant, single owner, and failing test before editing source.

- **Batch A — Small foundations (`core`, `dom`, `tools`):** Gaps 20, 21, 13 (`core`/`tools`), Gaps 6, 5 (`dom`), Gap 12 (`tools`).
- **Batch B — Motion vocabulary (`moves`):** Gaps 10, 4, 14, 15 (done, below).
- **Batch C — Engine survives a throw, scrollytelling, readiness & verification (`core`, `dom`, `tools`):** Gaps 25, 16, 22, 17 (done, below).
- **Batch D — Reels: timeline, text, browser bundle:** Gaps 18, 24, 19 (done, below).
- **Batch E — Interaction: layout places, layout shifts, release speed:** Gaps 3, 2, 7 (done, below).
- **Batch F — 3D beside the DOM, for the cookie brief:** Gap 9 (done, below).
- **Batch G — Smoothed inputs and canvas particles:** Gaps 23 and 11 (done, below).
- What this plan deferred or scoped out, Gap 8 among it, is tracked in [deferred-plan.md](deferred-plan.md).

## Batch G: smoothed inputs and many particles (done)

An agent building the cookie brief tilts and parallaxes objects by a spring-smoothed pointer and scrubs 3D beats by
a spring-damped scroll, one smoothed number shared by every element that reads it; an agent building sparks, rain or
a trail spawns and removes a thousand particles a second and draws them on a canvas without the frame stalling.

- **Gap 23 (`core`), `engine.smooth`.** `Engine` gains `smooth(source: Value, options?: SmoothOptions): Signal`.
  - **Types.** `Signal = { readonly current: number; readonly speed: number }`; `Value` extends it with `set`.
    `RunOptions.time` takes a `Signal` and `LaneOptions.weight` a `number | Signal`, so a smoothed value drives a run
    and weights a lane as a value does. `SmoothOptions = { stiffness?: number; damping?: number }`, a unit-mass
    spring as `SpringParams` is, with the same defaults 170 and 26; `moves/math/spring.ts` owns those defaults and
    `springs.ts` reads them from there. Each must be finite and above 0, else `RangeError`; a source this engine did
    not make, or a smoothed value as the source, is a `TypeError`. Both are checked before the engine takes an id or
    emits a call.
  - **The number.** `value.ts` owns it. The smoothed value starts at the source's number when it is made, at rest. At
    each source set at `at` to `n`, it begins a segment from where it is at `at` and as fast as it moves there,
    heading for `n`: its number at `t` in the segment is `n + spring(offset, speed, (t - at) / 1000).offset`, and its
    `speed` the spring's own speed, in units per second. A second set at the same `at` first drops that segment and
    then begins its own from the segment before. `spring` at 0 seconds returns its offset and speed unchanged. The
    segment lands exactly on `n`, with speed 0, at `at + landing`, where `landing` is the ms after which `springTo`
    lands for that offset and speed (0 when both are 0); `moves/math/spring.ts` owns that landing time and both
    `settle` and the smoothed value read it there. The number is a pure function of the source's sets and the time,
    so it is the same at every frame rate, in a timeline seek and in a replay. It keeps its segments as a value keeps
    its sets (from `now - 200` and the one before).
  - **Runs and lanes on it.** Every value read in `element.ts` (run times, lane weights, the start sample at `at - 1`,
    which stays `number(at) - speed(at) / 1000`) dispatches on the kind of value, so a clock run that takes over from
    a run on a smoothed value starts at its speed through the move. A smoothed value never ends a run: a move it drives
    must return a pose for every number (`scrub`, a tilt), and one that returns `null` throws a `RangeError` that names
    `scrub`, so the engine drops the run as it drops any move that throws. A run on a smoothed value, or a lane
    weighted by one, keeps the loop ticking while the value has not landed at `now`, and lets it sleep once it has.
  - **Calls.** `smooth` emits `{ kind: "smooth", time, value, source, stiffness, damping }` with the defaults filled
    in; `replay` keeps its values (for `set` and a source) apart from its signals (for a run's time and a lane's
    weight) and makes it again. A source set needs no call of its own for its smoothed values.
- **Gap 11 (`core`), a call costs what it can change.** A move reads another element only through `world.poseOf`, so
  what an element's segments learn depends on its own runs, its values and the elements it reads, and nothing else.
  - The engine marks an element a **reader** the first time one of its moves calls `world.poseOf` (each element's
    moves get a `world` that marks it, then asks the engine's); the mark stays until it leaves the page. It keeps the
    elements that may hold a segment not learned yet as **pending**, and for each value and smoothed value the
    elements that run on it or weight a lane by it as its **users**.
  - A call on element `E` (a run, a change, a stop, a lane, a release, a removal) first learns the started segments of
    the pending elements, then makes its change, then forgets and relearns from `now` only `E` and the readers. An
    element that is neither was not changed by the call and reads nothing it changed, so it learns what it would have.
  - A set on a value first learns the pending elements' started segments, then sets the number, then ends the runs
    its users end there (`endValueRuns`, now before the relearn, so a segment starting at that `now` learns from the
    ended run's rest), then forgets and relearns from `now` its users, its smoothed values' users and the readers.
  - The recovery from a move that throws keeps relearning every element.
  - The engine keeps its elements in insertion order in a set, so removing one takes constant time.
- **`core`, a set and a segment at the same time.** A run started at `now` on a lane above a value run, then a set at
  `now` that ends the value run, starts from the value run's rest and its speed from it, not from its start pose.
- **Gap 11 (`dom`), `createCanvasWriter`.** In `src/dom/canvas.ts`, exported from `gerak/dom`:
  `createCanvasWriter<N extends object>(options: { canvas: HTMLCanvasElement; draw: (context: CanvasRenderingContext2D, node: N, pose: Pose) => void }): CanvasWriter<N>`,
  `CanvasWriter<N> = Writer<N> & { redraw(): void }`. A node is any object the app keeps for a particle. A canvas with
  no 2D context is a `TypeError` at creation.
  - `write` keeps a copy of the node's pose and `detach` forgets it; neither draws. `flush` draws when a write, or a
    detach of a node it held, came since the last draw, so a page that routes DOM nodes elsewhere does not redraw the
    canvas for them.
  - A draw resets the transform, clears the whole bitmap (`0, 0, canvas.width, canvas.height`), sets the transform to
    the scale `ratio = canvas.width / canvas.clientWidth` (1 when `clientWidth` is 0), read at every draw, and draws
    each node in ascending `z` (non-finite counts as 0), ties in first-write order: save, `beginPath`, translate by
    (`x`, `y`) in CSS px from the canvas's top left, rotate by `rotate` degrees clockwise, scale by
    (`scale`·`scaleX`, `scale`·`scaleY`), `globalAlpha` = `clamp(opacity, 0, 1)`, call `draw(context, node, pose)`
    with the node's origin at its centre, and restore in a `finally`. A missing or non-finite key counts as its
    identity (opacity 1); a node whose clamped opacity is 0 is not drawn. Poses are the same units and directions as
    a DOM pose, but a canvas node has no layout: its rest pose is where it is.
  - `redraw()` draws at once; the page calls it after resizing the canvas, which clears it.
  - A page with DOM elements and particles runs one engine on `routeWriters(isDomNode, createDomWriter(), canvas)`.
- **Gap 11 (`tools`).** A canvas particle page (seeded, device pixel ratio 2) renders to the same bytes twice under
  `gerak render --verify`.

| # | Invariant | Owner | Test |
| --- | --- | --- | --- |
| E39 | A smoothed value's `current` and `speed` equal the closed-form spring from its source's sets at every time, are continuous across a set mid-travel, land exactly on the last number with speed 0, and read the same on a 16 ms clock, a 33 ms clock and a straight jump; two sets at one time leave it at rest when the second returns it to where it was; a run on it and a lane weighted by it keep ticks coming until it lands and then the clock goes idle, and so does a stopped run on it; a `springTo` taking over 1 ms and 0.2 ms after a source set starts at its speed; a move on it that returns `null` throws once and its run is dropped; its kept segments stay bounded over 10 000 sets; a timeline that sets the source in `build` shows the same poses playing at 60 and 30 fps and seeking forward and back; a replay writes what the session wrote; bad options, a foreign source and a smoothed source throw before any call is emitted. | `core` (`value.ts`, `engine.smooth`) | `smooth.test.ts` on the manual clock; `e7-replay.test.ts` gains a smoothed run |
| E40 | Making 200 elements with a run, or removing 200, beside 4000 settled elements takes under 4 times as long as beside 200; making 4000 elements with a run at one time, or 4000 with runs scheduled at later times, takes under 32 times as long as making 500 (a cost per pair of elements would take 64); a follower made in a burst still learns from its leader's change at that time; every existing core test passes unchanged. | `core` (`engine.ts`) | `call-cost.test.ts` |
| E41 | A run started at `now` above a value run that a set at `now` ends starts from the ended run's rest. | `core` (`engine.ts`) | `e5-value.test.ts` |
| E42 | The canvas writer draws each node with its transform and opacity in `z` then first-write order (non-finite `z` as 0), skips a node whose opacity clamps to 0, draws a non-finite opacity at 1, starts each node on a fresh path, draws only after a write or a detach of a node it held (not for DOM writes through `routeWriters`), forgets a detached node, scales by the canvas's ratio, and `redraw` draws again after a resize; a canvas particle page renders twice to the same bytes with no page error. | `dom` (`canvas.ts`), `tools` | `canvas-browser.test.ts` in Chromium; `page-tools.test.ts` with a canvas fixture |

## Batch D: reels play, loop and seek from one scene (done)

A reel author writes the scene's calls once; the page plays it, loops it without rebuilding the page by hand,
seeks and pauses it from a debug bar, splits its headline into letters with a staggered start, and runs from one
file with no bundler.

- **Gap 18 (`core`), `createTimeline`.** In a new `src/core/timeline.ts`, exported from `gerak`:
  `createTimeline<N>(options: TimelineOptions<N>): Timeline` with
  `TimelineOptions<N> = { clock: Clock; writer: Writer<N>; ms: number; loop?: boolean; build: (engine: Engine<N>) => void }`
  and `Timeline = { readonly ms: number; readonly time: number; readonly playing: boolean; play(): void; pause(): void; seek(time: number): void; onTime(listener: (time: number) => void): () => void }`.
  - **A build** is a fresh `createManualClock(0)` and `createEngine` on it, then `build(engine)`. The scene is the
    calls `build` makes; every `at` in them is a scene time in ms. Calls made on that engine after `build` returns
    are lost at the next build.
  - **Showing scene time `t`**: when `t` is at or after the build's clock, `clock.to(t)`; when before it, a new build
    and then `clock.to(t)`. After a new build has shown `t`, every node the previous build wrote and the new one did
    not is detached through `options.writer`, once. The engine's writer passes `write` and `detach` through and holds
    `flush`; the show then calls `options.writer.flush?.()` once when anything was written or detached during it. The
    orphan detaches, the flush and `time = t` happen in a `finally`, so a throw from the scene (E23) still leaves the
    show complete, and then reaches the caller. Then each `onTime` listener gets `t`.
  - **Removal.** `remove` has no `at`, so in `build` it takes the node out at scene time 0; an element leaves a scene by
    a run (to `opacity: 0`, or out of view), and stays in the page for every scene time.
  - **Playing.** `createTimeline` builds and shows 0, paused. `play()` notes the anchor (the page clock's `now` and
    the scene time; at `ms` without `loop`, it first shows 0) and schedules a page-clock tick. The timeline keeps its
    own scheduled flag, so it never has two ticks waiting. Each tick while playing reads `raw = anchorScene + now - anchorNow`.
    Without `loop`, at or past `ms`, it sets `playing` false and then shows `ms`, scheduling nothing. Otherwise it
    schedules the next tick, then shows `raw` (with `loop`, `wrap(raw, ms)` from `moves/math/numbers.ts`, the anchor
    unchanged across wraps; a wrapped time below the shown one rebuilds). `pause()` sets `playing` false, stops
    scheduling and calls the `onTime` listeners with `time`; `play()` calls them too. `seek(t)` throws a `RangeError`
    for a non-finite `t`, clamps it to `[0, ms]`, shows it at once and re-anchors, playing or not. `time` is the last
    scene time shown. `ms` must be finite and above 0 (`RangeError`).
- **Gap 18 (`dom`), `scrubber`.** In `src/dom/scrubber.ts`, exported from `gerak/dom`:
  `scrubber(timeline: Timeline, options?: { parent?: Element }): () => void` appends to `parent` (default
  `document.body`) a bar fixed to the bottom of the view, above the page, with a play/pause button, a range input
  from 0 to `ms` in steps of 1, and the time in ms. Moving the input pauses and seeks; the button plays or pauses;
  every `onTime` updates the input, the readout and the button. The returned function removes the bar and its
  listener. The page decides when to show it, for instance on `?debug=1`.
- **Gap 24 (`moves`), `stagger`.** In `src/moves/stagger.ts`:
  `stagger(i: number, count: number, options: { each: number; from?: "start" | "end" | "center" | number }): number`
  is `each` times the distance of item `i` from the origin: 0, `count - 1`, the middle, or the given index (default
  `"start"`). For `"center"` with an even count the two middle items are both at distance 0 and the rest step by
  whole items from them. `count` is a whole number of at least 1, `i` a whole number below it, `each` finite and at
  least 0, a numeric `from` finite; otherwise `RangeError`.
- **Gap 24 (`dom`), `splitText`.** In `src/dom/text.ts`:
  `splitText(node: HTMLElement, options?: { by?: "letters" | "words" }): HTMLElement[]` (default `"letters"`).
  - It reads the node's text (on a later call whose node still holds exactly the children the last call made, the text
    that call read), collapses whitespace runs to one space and trims it, and replaces the node's children with: a
    visually hidden, absolutely positioned span holding that text for assistive technology, and the split spans, each
    `aria-hidden="true"`. Between two words is an `aria-hidden="true"` span holding one space with
    `white-space: pre-wrap`, so the space keeps its width in a flex or grid container and a line may still break there.
    Empty text gives no spans.
  - `"words"`: one `span` per word with `display: inline-block`; it returns them in reading order.
  - `"letters"`: one `span` per word with `display: inline-block; white-space: nowrap`, holding one
    `display: inline-block` `span` per grapheme (`Intl.Segmenter`); it returns the letter spans in reading order.
- **Gap 19 (packaging), the browser bundle.** `src/browser.ts` re-exports `src/core/index.ts`,
  `src/moves/index.ts` and `src/dom/index.ts` with `export *` (a name two of them export fails the typecheck).
  `npm run build` bundles it with `esbuild` (an exact devDependency) into `dist/gerak.browser.js`, one ES module with
  no `import`; `package.json` exports it as `gerak/browser` with its declarations. A page with no bundler maps
  `gerak`, `gerak/moves` and `gerak/dom` to that file in an import map. `docs/engine.md` states the files
  `gerak render` writes (names, frame rate) and that `ffmpeg` reads them as an image sequence at that rate, with an
  audio input muxed beside it.

| # | Invariant | Owner | Test |
| --- | --- | --- | --- |
| E28 | A timeline shows the same pose on every node at scene time `T` whether it played there at 60 fps, at 30 fps, seeked straight there, seeked past `T` and back, or looped there `k` times (with the wrapped time computed from the first anchor); a node only an earlier build wrote is detached once; every show flushes at most once, after its detaches; a scene that throws still completes its show; `play`, `pause`, `play` in one frame leaves one tick waiting; without `loop` the timeline stops at `ms` with `playing` false when its listeners hear `ms`, and the page clock goes idle; `seek(NaN)` throws. | `core` (`timeline.ts`) | `timeline.test.ts` on manual page clocks and the collecting writer |
| E29 | The scrubber's input seeks and pauses the timeline, its button plays and pauses it, it follows `onTime`, and its returned function removes it. | `dom` (`scrubber.ts`) | `scrubber-browser.test.ts` in Chromium |
| E30 | `stagger` gives `each` times the distance from each origin, with both middle items at 0 for an even `"center"`, and refuses bad input; `splitText` returns one span per word or grapheme in reading order, keeps the text readable to assistive technology once, wraps words so a line never breaks inside one but may break between them, keeps the space between words in a flex container, splits the original text again on a second call, and reads the new text once the app has replaced the node's children. | `moves` (`stagger.ts`), `dom` (`text.ts`) | `stagger.test.ts`; `text-browser.test.ts` in Chromium |
| E31 | `dist/gerak.browser.js` has no `import`, exports every name the three entry points export, and runs an engine in Chromium on a page that maps the three specifiers to it with an import map. | packaging (`src/browser.ts`, `scripts/build.mjs`) | `bundle.test.ts` (names, no imports) and a Chromium page test |

## Batch F: 3D beside the DOM (done)

An agent building the cookie brief (motion5's Warm Batch: a Three.js jar and cookies that travel to DOM slots as the
page scrolls) moves 3D objects and DOM elements with one engine, puts a 3D object on a DOM slot, and renders the page
the same way twice in `gerak render`.

- **`core`, `scaleZ`.** `compose.ts` multiplies `scaleZ` on `add` lanes, as it does `scale`, `scaleX` and `scaleY`.
- **`moves`, the projection math.** In `src/moves/math/space3d.ts`, exported from `gerak/moves`:
  `Lens3d = { x?, y?, z?, rotate?, rotateX?, rotateY?, fov }` (a camera: world position, turn in degrees, vertical
  field of view in degrees), `project3d(point, lens, stage)`, `unproject3d(point, lens, stage, depth)` and
  `viewSize3d(lens, stage, depth)`, with `stage = { width, height }` in px from its top left. Copied from `motion5`
  (`packages/core/src/geometry/stage3d.ts` and the `matrixFromEuler3d` they use from `rotation3d.ts`) with the matching
  cases of `test/stage3d.test.ts` and `test/rotation3d.test.ts`, renamed `rotation*` to `rotate*`. The turn is
  `Rz·Rx·Ry` (Three.js Euler order `"ZXY"`); `space3d.ts` is the one owner of that order and exports it as
  `EULER_ORDER_3D`. Nothing else from `motion5`.
- **`moves`, the lens's aspect.** `Lens3d` also takes `aspect?`; `project3d`, `unproject3d` and `viewSize3d` use it,
  else `stage.width / stage.height`.
- **`three`, `createThreeWriter`.** A new folder `src/three`, exported as `gerak/three`; `three` is an optional peer
  dependency, and `three` and `@types/three` are exact devDependencies; `src/three` imports `three`, `core` and
  `moves`, and nothing else imports `src/three` (the browser bundle leaves it out).
  `createThreeWriter(options: { render: () => void }): Writer<Object3D>`:
  - **Rest.** The first write to an object captures its rest: position, quaternion, scale, `visible`. The engine's
    rest pose is an offset from it, so `engine.element(object, {})` leaves the object where the app put it.
  - **Transform.** Every write sets the object from its rest and the whole pose, so a key the pose stops carrying
    returns to rest. Position = rest + (`x`, `y`, `z`) in the parent's units and axes (Three.js: `y` up, `z` toward
    the viewer). Quaternion = rest · Euler(`rotateX`, `rotateY`, `rotate` in degrees, order `EULER_ORDER_3D`): the
    turn is in the object's own axes after its rest turn, counter-clockwise seen from `+z` for `rotate`; a model that
    needs turning about other axes goes in a `Group` the engine moves. Scale = rest × (`scale`·`scaleX`,
    `scale`·`scaleY`, `scale`·`scaleZ`).
  - **Opacity.** `u = clamp(opacity, 0, 1)`. The first write that carries `opacity` clones every material of the
    object's meshes (a `Material[]` element by element), so no other object changes; a descendant this writer also
    writes is not part of the object's meshes, and keeps its own. Each clone gets `opacity = captured × u` and
    `transparent = captured transparent || u < 1`, with `needsUpdate` set when `transparent` changes; dropping
    `opacity` restores both. A mesh whose material the app replaced since is captured again. `visible` = rest
    `visible` and not (`opacity` given and `u` is 0). `detach` disposes the clones.
  - Other keys are ignored. `detach` removes the object from its parent. `flush` calls `render()` once when anything
    was written or detached since the last flush. A canvas resize clears it with no pose change, so the page calls
    `render()` itself after `renderer.setSize`.
- **`three`, `lensOf`.** `lensOf(camera: PerspectiveCamera): Lens3d` updates the camera's world matrix, then reads its
  world position, its world turn as `EULER_ORDER_3D` degrees, `getEffectiveFOV()` and `aspect`, so `project3d` with it
  agrees with what the camera draws.
- **`dom`, `place` from an origin and `routeWriters`.** `place(node, origin?)`: with `origin`, both nodes' inline
  transforms are taken out together and the point is in px from the top left of `origin`'s content box (inside its
  border), for a canvas stage. `place` reads the page as it is now, so it is read when the page is set up, resized or
  scrolled to the point that matters, never inside a move. `routeWriters(is, a, b)` with
  `is: (node: A | B) => node is A` returns a `Writer<A | B>` that writes and detaches each node with the writer `is`
  picks, and flushes `a` then `b`; `isDomNode(node: unknown): node is DomNode` is the guard for DOM nodes. A page
  with DOM elements and Three.js objects runs one engine on
  `routeWriters(isDomNode, createDomWriter(), createThreeWriter(...))`: one clock, one timeline, lanes and `follow`
  within each kind. A DOM pose is px with `y` down and `rotate` clockwise; a Three.js pose is world units with `y`
  up and `rotate` counter-clockwise, so a move that reads a DOM element's pose for a 3D object converts it
  (`x · unitsPerPx`, `-y · unitsPerPx`, `-rotate`).
- **Putting a 3D object on a DOM slot.** With `stage = { width: canvas.clientWidth, height: canvas.clientHeight }`
  (CSS px, not the drawing buffer) and `depth` the object's rest depth from `project3d`,
  `unproject3d(place(slot, canvas), lensOf(camera), stage, depth)` is the world point drawn at the slot's centre; minus
  the object's rest position (when its parent is the scene) it is the pose. `viewSize3d(...).unitsPerPx` times a slot's
  px size is its size in world units.
- **`tools`, WebGL.** Every Chromium the tools launch draws WebGL in software: `--use-gl=angle`,
  `--use-angle=swiftshader`, `--enable-unsafe-swiftshader`. The deterministic launch adds `--deterministic-mode` and
  `--enable-begin-frame-control` and no longer passes `--disable-gpu`. `render`'s frames of a Three.js canvas stay
  byte-identical with no extra wait before capture (22 runs, 8 of them in parallel).

| # | Invariant | Owner | Test |
| --- | --- | --- | --- |
| E35 | The copied projection cases hold; for random lenses (aspect given or not) and points, `project3d` with `lensOf(camera)` agrees with Three.js's own projection through that camera within 1e-6 of the stage, also before the camera has rendered and with a camera aspect unlike the stage's, and `unproject3d` inverts it. | `moves` (`space3d.ts`), `three` (`lensOf`) | `space3d.test.ts`; `test/three/lens.test.ts` in Node |
| E36 | `engine.element(object, {})` leaves the object exactly at its captured rest; each key moves, turns or scales as specified and returns to rest when dropped; `opacity` clamps, scales and restores each material (arrays too), keeps a material transparent at rest transparent, never changes another object sharing a material (also when written before it is in a scene), and leaves a written descendant's own opacity alone; `flush` renders once per tick that wrote or detached and never on an idle tick; `detach` removes the object and disposes its clones. | `three` (`createThreeWriter`) | `test/three/writer.test.ts` in Node with a real engine and the manual clock |
| E37 | `routeWriters` sends each node's writes and detaches to the writer `is` picks and flushes both in order; `place(node, origin)` is the node's layout centre from `origin`'s content-box top left, also when both carry a pose and `origin` has a border. | `dom` | `writer.test.ts`; `layout-browser.test.ts` |
| E38 | A page with a Three.js scene renders twice to the same bytes under `gerak render --verify` with no page error, `check` and `replay` load it with no page error, the existing render tests stay byte-identical, and a cookie put on a DOM slot through `unproject3d` (canvas at device pixel ratio 2) draws its centre within 1 px of the slot's centre. | `tools`, `three` | `page-tools.test.ts` with a Three.js fixture page |

## Batch E: interaction keeps layout and release speed (done)

An interactive page reorders a list, reflows a container, flies a card to another element's place, and throws what
the pointer lets go of; each element stays where it was seen and keeps the speed it had.

- **Gap 3 (`dom`), `place`.** In `src/dom/layout.ts`: `place(node: DomNode): { x: number; y: number }` is the centre
  of the node's layout box in page coordinates (the bounding box's centre plus `scrollX` and `scrollY`), read with the
  node's inline `transform` property removed and restored exactly within the call (an SVG `transform` attribute
  stays counted): its own pose is not counted, its ancestors' poses are. `place(b) - place(a)` as `x` and `y` puts
  `a`'s centre on `b`'s layout place when `a`'s ancestors are not scaled or rotated; under a scaled or rotated
  ancestor a page distance is not a local `translate`.
- **Gap 2 (`core`), `engine.draw()`.** `Engine` gains `draw(): void`: it composes and writes every element at the
  clock's `now` with the tick's own body (guard, flush and throw included), without clearing the scheduled flag: when
  a tick is already scheduled it stays the only one; when none is and something moves, one is scheduled. It is a
  frame, not a call: no `Call` is emitted.
- **Gap 2 (`moves`), `shift`.** `shift: Move<ShiftParams>`,
  `ShiftParams = SpringParams & { by: { x?: number; y?: number } }`: each of `x` and `y` in `by` starts at
  `(start.pose[name] ?? 0) + by[name]` with the speed it had and springs to 0 as `springTo` does, landing on 0 and
  then returning `null`. On an `add` lane, `by` the opposite of a layout move cancels it at once and then travels to
  the new place; a second shift mid-travel adds to what is left.
- **Gap 2 (`dom`), `relayout`.** `relayout(engine, elements, change, options?)` with
  `options = SpringParams & { lane?: string }`: it reads `place` of each element's node, calls `change()`, reads
  again, and takes each node's move minus the move of its nearest ancestor among `elements`. A node out of the
  document is skipped. Each element whose move is at least 0.01 px in `x` or `y` runs `shift` with `by` its opposite
  on `lane` (default `"layout"`, an `add` lane when new). Then `engine.draw()`, so no painted frame shows the jump,
  even when called inside an animation frame. The moves are page px, so the same ancestor limit as `place` holds.
- **Gap 7 (`core`), release speed.** `value.ts` owns how fast a value moves. It keeps every set at or after
  `now - 200` and the one before them. `speedAt(value, time)` in units per second: with `L` the last set at or before
  `time` (the initial number counts as no set), it is 0 when there is no `L`, when `time - L.at > 100`, or when no
  set lies in `[L.at - 100, L.at)`; otherwise it is the slope from the oldest set in `[L.at - 100, L.at)` to `L`.
  `Value` gains `readonly speed: number`, `speedAt` at `now`.
- **Gap 7 (`core`), the start sample.** `value.ts` owns the one reader every value read in `element.ts` and the engine
  goes through (run times, lane weights, the `ended` check, and so `poseOf` too). It returns `valueAt(time)`, except
  while a segment learning its start at `at` composes its sample at `at - 1`: a read at exactly `at - 1` then returns
  `valueAt(at) - speedAt(at) / 1000`, and a run on a value counts as ended there exactly as at `at`. Reads at any
  other time are untouched. A segment learned inside that sample clears the sample while it composes its own view at
  its start, sets its own while it composes its own `at - 1`, and puts the outer one back after (`finally`). A clock
  run that takes over from a run on a value (or from a follower of one) starts at the value's speed through the move.

| # | Invariant | Owner | Test |
| --- | --- | --- | --- |
| E32 | `place` gives the layout centre of a translated, rotated and scaled node, HTML and SVG, as if it had no pose, counts a moved ancestor, and leaves the node's transform as it was. | `dom` (`layout.ts`) | `layout-browser.test.ts` in Chromium |
| E33 | Across `relayout` the node's painted centre does not move (within 0.5 px), also when called inside an animation frame; it then travels to its new place and lands there; a second `relayout` mid-travel keeps its pose and speed continuous; a child of a moved listed parent is not shifted twice. `draw()` writes what the next tick would, emits no call, and with a tick already scheduled leaves exactly one waiting. | `dom` (`relayout`), `moves` (`shift`), `core` (`draw`) | `layout-browser.test.ts`; `shift.test.ts`; `draw.test.ts` on the manual clock |
| E34 | A value set every 16 ms climbing 2 units per ms reads `speed` 2000; a `springTo` started 8 ms after the last set, over a run on that value, starts at that speed in `start.speed`; held still for 150 ms it reads 0 and starts at rest; one set after 200 ms of stillness reads 0; a set that ends a value run and a takeover at the same time start without a spike; a follower of a value-driven leader hands over at the leader's speed; a recorded drag replays the same. | `core` (`value.ts`, the start sample in `element.ts`) | `release-speed.test.ts`; `e7-replay.test.ts` unchanged |

## Batch C: a throwing move, scroll, readiness and scroll checks (done)

A scrollytelling page drives `scrub` runs from scroll through `value.set`, waits for its assets before frame 0, and
is checked by scrolling it down and back up. This batch makes each of those hold.

- **Gap 25 (`core`), the guard.** `engine.ts` wraps every step it makes from a move (in `run`, `change` and the
  `remove` exit) in one guard. When a move throws, the guard marks its run as the one that failed, unless a run is
  already marked: the innermost throw wins, so a follower reading a throwing leader through `poseOf` blames the
  leader. Every entry point clears the mark when it starts.
  - **`run`, `change`, `remove`** keep their rollback: the call is undone and its error is thrown from the call.
  - **A tick** drops the marked run (as `drop` does: it never ran from then on), clears the mark, relearns, and
    composes that element again, until it composes or no run is marked. It finishes the tick for every element,
    detaches, prunes, flushes and schedules as usual, then throws the first error it caught. A throw no run is marked
    for is thrown at once, as today.
  - **`value.set`** keeps the new number. It drops the marked run the same way around its settle, relearn and
    `endValueRuns`, schedules, then throws the first error it caught.
  - A dropped run's handle does nothing: `change` and `stop` on it are no-ops. A writer that throws is out of scope.
    Which tick catches a throw depends on the frame rate, so frame-schedule parity is not promised for a run that
    throws.
- **Gap 16 (`dom`), `scrollValue`.** In a new `src/dom/scroll.ts`, exported from `gerak/dom`:
  `scrollValue(engine: { value(initial: number): Value }, options?: ScrollOptions): Scroll` with
  `ScrollOptions = { container?: Element; section?: Element; span?: "pass" | "pin" }` (vertical scroll only) and
  `Scroll = { value: Value; cross(at: number, listener: (direction: "forward" | "back") => void): () => void; stop(): void }`.
  - The view `V` is the viewport (`0` to `innerHeight`) or `container`'s bounding box; `S` is `section`'s bounding
    box; both in viewport coordinates.
  - No `section`: `scrollTop / (scrollHeight - clientHeight)` of the container or the page; 0 when that range is 0
    or less.
  - `span: "pass"` (default): `(V.bottom - S.top) / (S.height + V.height)`, 0 as the section's top enters the view's
    bottom, 1 as its bottom leaves the view's top; 0 when the denominator is 0.
  - `span: "pin"`: `(V.top - S.top) / (S.height - V.height)`, 0 when the section's top meets the view's top, 1 when
    its bottom meets the view's bottom (where a sticky child stays pinned). When `S.height - V.height` is 0 or less,
    the number is 1 once `S.top <= V.top`, else 0.
  - The number is clamped to `[0, 1]`, is never NaN, and is read once at creation (as the value's initial number,
    no `set`). It is recomputed on the container's (or window's) `scroll` (passive) and when the container, the
    section or the document element changes size (`ResizeObserver`) or the window resizes, and `value.set` runs
    only when it changed.
  - `cross(at, listener)` calls `listener("forward")` when a change takes the number from below `at` to `at` or
    above, `listener("back")` when it takes it from `at` or above to below; never at creation. It returns its
    unsubscribe. `stop()` removes every listener and observer; the value keeps its last number.
  - `reducedMotion(): boolean` reads `matchMedia("(prefers-reduced-motion: reduce)").matches`.
  - A move on a scroll value runs on the number's units: `ms: 1` spans the whole travel.
- **Gap 22 (`dom`, `tools`), readiness.** The page global is `window.__gerakReady`, an array of promises.
  `ready(promise: Promise<unknown>): void` in `src/dom/ready.ts` (exported from `gerak/dom`) appends to it,
  creating it when missing; a page without `gerak` may push to it itself. Call it while the page loads, before the
  page's scripts finish. `loaded()` in `src/tools/page.ts` is its one owner on the tools side: after `networkidle`
  and `document.fonts.ready` it awaits every promise in the array, again while new ones appear, for at most 15 s.
  A rejection is recorded as a page error (so `check` is not clean and `render --verify` fails); a timeout throws
  `gerak: the page's ready() promises did not settle in 15 s` and says that under virtual time a promise waiting on
  `requestAnimationFrame` never settles. `check`, `replay` and `render` all go through `loaded()`.
- **Gap 17 (`tools`), scroll, hover and sizes in scripts.**
  - **Steps.** A burst is a list of steps. A step is a click tuple `[selector, after]` (as today), or
    `{ "click": selector, "after"?: ms }`, `{ "hover": selector, "after"?: ms }`, or
    `{ "scroll": share, "after"?: ms, "ms"?: ms }` (`share` in `[0, 1]` of the page's vertical scroll range,
    `ms` default 1000, `after` default 0). `parseScript` reads them into a closed union
    `Step = { kind: "click" | "hover"; selector; after } | { kind: "scroll"; to; after; ms }`, read with an
    exhaustive `switch`.
  - **Scrolling.** A scroll moves `document.scrollingElement` linearly from where it is to `share` of its range over
    `ms`, with `behavior: "instant"`. The next step's `after` counts from the scroll's end. In a virtual session the
    tool draws one frame per round trip while scrolling: it sets that frame's scroll position, waits for the page's
    `scroll` event (at most 100 ms, or not at all when the position did not change), then draws the frame. A real
    session scrolls from a page-side loop on real animation frames and waits for it to finish.
  - **Targets.** A click or hover target's centre is found when its step runs, after any scroll before it; one
    outside the viewport is an error. Hover moves the mouse to the centre.
  - **Jumps.** Every frame records `scrollY`. The jump allowance between two frames grows by how far the page
    scrolled between them, so plain content moving with the scroll and sticky content held by it are not jumps,
    and an animation stepping on top of the scroll still is.
  - **Sizes.** `gerak check` and `gerak replay` take `--sizes WxH,WxH` (default `1280x800`). With `--sizes`, the
    report is `{ clean, sizes: { "WxH": report } }`, clean when every size is; without it the report is unchanged.
  - **Real-clock numbers (check only, reported, never part of `clean`).** Each real session reports `longestGap`, the
    longest ms between two followed frames, and `idleFrames`, the animation frames the page requested (the tool's
    own follower excluded) during the last 1000 ms of its final settle.

| # | Invariant | Owner | Test |
| --- | --- | --- | --- |
| E23 | A move that throws in a tick or under `value.set` has its run dropped; the tick still writes, flushes and schedules every other element, the error is thrown once (from the tick or the `set`), later ticks do not throw, a leader's throw is not blamed on its follower, `value.set` keeps its number, and the dropped run's handle is a no-op. `run`, `change` and `remove` keep their rollback. | `core` (the guard in `engine.ts`) | `throw.test.ts` on the manual clock: a `loop` whose move ends early beside a moving element; a `scrub` that throws under `set`; a follower of a throwing leader; `change`/`stop` after the drop; E12's follow-loop test unchanged |
| E24 | `scrollValue` gives the formula's number for the page, a container and a section in both spans, clamped and never NaN (including a section shorter than the view), sets the value only when the number changes, follows scroll and resize, fires `cross` once per crossing in each direction and never at creation, and stops on `stop()`. | `dom` (`scroll.ts`) | `scroll-browser.test.ts` in Chromium |
| E25 | `check`, `replay` and `render` draw frame 0 only after every `__gerakReady` promise has settled; a rejection makes the run unclean; a promise that never settles fails with the timeout message. | `tools` (`loaded()`), `dom` (`ready`) | `page-tools.test.ts` with a fixture that becomes ready after a timer; `ready.test.ts` for `ready()` |
| E26 | A script that scrolls a page 0 → 1 → 0 is clean when its motion follows the scroll (plain, sticky and scroll-driven elements), and reports a jump when an element steps mid-scroll; hover and post-scroll clicks reach their targets; tuple scripts still parse; `--sizes` reports each size. | `tools` (`page.ts`, `commands.ts`) | `page-tools.test.ts` with a fixture page driven by a plain scroll listener; `scripts.test.ts` for parsing |
| E27 | A page whose element runs `scrub(keyframes, { ms: 1 })` on `scrollValue` passes `gerak check` scrolling 0 → 1 → 0, and fails when a keyframe steps. | `tools` with `dom` and `moves` | `page-tools.test.ts` integration fixture, added once E24 and E26 land |

## Batch A: core, dom & tools foundations (done)

- **Gap 20 (`core`):** `moving()` in `src/core/element.ts` returns `false` when `run.time !== undefined`. Persistent `Value`-driven runs write once and let the loop sleep until `value.set()`, future `run.at`, or pending/fading lane releases keep ticks scheduled.
- **Gap 21 (`core`):** `Writer<N>` gains optional `flush?(): void`. `createEngine` tracks a `dirty` flag across initial rest writes, tick pose writes, and detaches, invoking `writer.flush?.()` at most once per tick after all writes and detaches when `dirty` is set. `CollectingWriter` records flush timestamps in `flushes`.
- **Gap 13 (`core`, `tools`):** `ReleaseOptions` gains optional `at?: number`, `Call` (`kind: "release"`) records `at: number | undefined`, `engine` begins the release fade at `Math.max(release.at ?? now, now)` while keeping `active()` true when any lane event has `event.at > now`, and `replay` passes `at` when defined.
- **Gap 6 (`dom`):** `src/dom/index.ts` exports `DomNode = Element & ElementCSSInlineStyle` and types `createDomWriter<N extends DomNode = DomNode>()` so HTML and SVG elements share the same API without casts.
- **Gap 5 (`dom`):** `createDomWriter(options?)` maps `z` to rounded integer `z-index` (and clears it when absent), delegates any property in `options.custom` (`PropertyWriter<N> = (node, value, pose) => void`) exclusively without writing `--n` or CSS transform for it, and calls the custom writer with `undefined` once when a pose stops carrying a previously written key. `composeWriters(...writers)` combines writers across `write`, `detach`, and optional `flush` in order.
- **Gap 12 (`tools`):** `renderPage` accepts `loop?: boolean` and `gerak render` accepts `--loop`, asserting at least 2 frames where frame `0` and the final rendered frame match SHA-256 PNG bytes, reporting `looped` when `loop` is enabled, and failing `clean` / exiting non-zero otherwise.

| # | Invariant | Owner | Test |
| --- | --- | --- | --- |
| E13 | `createDomWriter()` writes and clears poses identically on any `DomNode` (HTML and SVG elements) without type casts. | `dom` | `e8-dom-browser.test.ts` writes and clears poses on an SVG `<path>`; `consumer/use.ts` type-checks HTML and SVG elements without casts |
| E14 | `createDomWriter()` maps `z` to rounded `z-index`, delegates `options.custom` keys exclusively with single-shot `undefined` clearing, and `composeWriters()` forwards `write`, `detach`, and `flush` in order. | `dom` | `e8-dom-browser.test.ts` verifies `z` rounding/clearing and `custom` writers on DOM/SVG nodes; `writer.test.ts` verifies `composeWriters` ordering and conditional `flush` |
| E15 | `el.release(lane, { ms, at? })` schedules lane fade-out at `Math.max(at ?? now, now)`, keeps the loop awake until finished, emits `at` in `Call`, and replays identically. | `core`, `tools` | `e10-hand-over.test.ts` verifies scheduled release hold/fade/sleep and past-`at` clamp; `on-call.test.ts` checks `at` emission; `e7-replay.test.ts` verifies replay parity |
| E16 | A non-ending run on a `Value` writes its pose and lets the loop sleep when nothing else moves; `value.set(n)` wakes the loop and updates the pose. | `core` | `e5-value.test.ts` verifies `clock.pending()` sleeps after a non-ending value run writes, wakes on `set()`, and stays awake only for future `at` or releasing lanes |
| E17 | `Writer.flush?.()` runs at most once per tick after all writes and detaches, and never runs on ticks where nothing changed. | `core` | `flush.test.ts` verifies ordering, batching across multiple elements, detach-before-flush, first-tick flush after `element()`, and zero flushes on no-op ticks |
| E18 | `renderPage(..., { loop: true })` and `gerak render --loop` pass iff at least 2 frames render and frame `0` matches the final frame byte-for-byte. | `tools` | `page-tools.test.ts` verifies `looped: true` on a periodic page, failure on a non-looping reel, failure on 1-frame renders, and CLI exit codes with `--verify --loop` |

## Batch B: motion vocabulary (done)

Every piece lives in `src/moves` and is exported from `gerak/moves`. A move's `t` is the run's own time: ms on the
clock, the value's number on a `Value`. Every `ms` and `at` below is in those units, so a value set from 0 to 1 drives
a move whose `ms` is 1.

- **Wrapping time (Gap 10):** `wrap(t, ms)` in `src/moves/math/numbers.ts` returns `((t % ms) + ms) % ms`. It is the
  only place a period is applied; `oscillate` and `loop` both call it, so whole-ms times `t` and `t + k·ms` give the same bits.
- **`oscillate` (Gap 10):** `Move<OscillateParams>`, `{ by: Pose; ms: number; phase?: number }`. Each property in
  `by` is `start.pose[name] ?? 0` plus `by[name] · sin(2π · wrap(t + phase · ms, ms) / ms)`; `phase` is a share of the
  period, default 0. It never returns `null`. On an `add` lane its start is 0, so it swings around 0.
- **`loop(move, { ms })` (Gap 10):** returns a `Move<P>` that calls `move(wrap(t, ms), start, params, world)` with the
  run's `start`. It never returns `null`; it throws a `RangeError` when `move` returns `null` before `ms`. It is
  seamless only when `move` gives the same pose at 0 and at `ms`; `gerak render --loop` checks that.
- **`scrub(move, { ms })` (Gap 14):** returns a `Move<P>` that calls `move(clamp(t, 0, ms), start, params, world)`. It
  never returns `null`; it throws a `RangeError` when `move` returns `null` inside `[0, ms]`. Core's rule that a value
  run ends at its first `null` stays as it is; a scrubbed run never meets one, so setting the value back plays the
  move backwards.
- **`keyframes` (Gap 15):** `Move<KeyframesParams>`, `{ stops: readonly { at: number; to: Pose; ease?: Ease }[] }`.
  `at` is finite, at least 0 and never below the stop before it; there is at least one stop. Each property eases
  from the value it had at the previous stop (at 0, `start.pose[name]`, or its own first `to` when the start has
  none) to its `to`, with that stop's `ease` (default linear). A property a stop leaves out holds its value through
  that stop. It returns the last stop's values until `last.at + 1`, then `null`, as `easeTo` does. Bad stops throw a
  `RangeError` on the first call.
- **`path(data)` (Gap 4):** `path(data: string | readonly Cubic[]): Path` reads SVG path data (every command, absolute
  and relative, arcs and quadratics made cubic) or cubics, and builds the arc-length table once. It throws a
  `RangeError` for malformed data, an empty path, or more than one subpath. `Cubic` is
  `{ x0, y0, x1, y1, x2, y2, x3, y3 }`.
- **`along` (Gap 4):** `Move<AlongParams>`, `{ path: Path; ms: number; ease?: Ease; rotate?: boolean }`. The share
  `u = ease(clamp(t / ms, 0, 1))` (default linear) is a share of the path's length. `x` and `y` are `start.pose` plus
  the point at `u` minus the path's first point: the element travels the path's shape from where it is, with no jump.
  With `rotate: true`, `rotate` is `start.pose.rotate ?? 0` plus how far the heading has turned since the path's start
  (degrees, down is 90), unwrapped so it never steps by 360 where the heading passes ±180. It returns `null` from `ms + 1`, as `easeTo` does.
- **Copied from `motion5`** (`C:\Data\dev\motion5\motion5\packages\core`), with their tests: `src/path/arc-length.ts`
  and `src/path/along.ts` (with `test/along.test.ts`); `pathFrom` and the arc conversion in `src/geometry/path-data.ts`
  (with the `pathFrom` and `arcPath` cases of `test/path-geometry.test.ts`). Nothing else from `motion5`.

| # | Invariant | Owner | Test |
| --- | --- | --- | --- |
| E19 | `oscillate` and `loop(move, { ms })` give bit-identical poses at whole-ms `t` and `t + k·ms`; `oscillate` at `t = 0` with phase 0 is its start; `loop` throws when the move ends before `ms`. | `moves` (`wrap`) | `loop.test.ts`: `toBe` equality at `t` and `t + 3·ms` for both, start equality, the throw |
| E20 | `along` starts at the element's pose, covers equal path length in equal time (within 2%), ends at its start plus the path's end minus its first point, and turns `rotate` by the heading's change, smoothly through a whole circle; `path()` reads every SVG command and refuses bad, empty and multi-subpath data. | `moves` (`path.ts`) | `path.test.ts` with the copied `along`, `arc-length` and `pathFrom` cases, adapted to `Path` and `rotate` |
| E21 | A run `{ time: value }` of `scrub(easeTo, …)` or `scrub(arc, …)` set 0, past `ms`, 0, then halfway shows its start, its end, its start and its midpoint, and never ends. | `moves` (`scrub`) | `scrub.test.ts` drives a real engine with the manual clock and collecting writer; without `scrub` the run ends past `ms` and the later sets are ignored |
| E22 | `keyframes` shows each stop's `to` at its `at`, eases between stops with each stop's ease, holds what a stop leaves out, ends at `last.at + 1`, and refuses bad stops. | `moves` (`keyframes`) | `keyframes.test.ts` |

## Gap 1: follow (done)

- **`poseOf`.** Every move is called as `move(t, start, params, world)`. `world.poseOf(element, time)` is the pose
  `element` shows at clock time `time`: its offset from its own layout place, composed over all its lanes, exactly
  what the writer is given at that time. It throws for a time older than the engine keeps (the last frame minus
  1 ms) and when elements follow each other in a loop.
- **Reading it in a move.** A clock run reads another element at its own time, `start.at + t`. A run on a value has
  no clock time, so it does not follow.
- **The layout rule.** `poseOf` is an offset from the followed element's own layout place. A follower laid out at the
  same point lands on it; one laid out elsewhere adds the difference in its offset.
- **`follow` in `moves`.** `follow({ target, offset, ms, props })` joins the target's pose plus `offset` over `ms`,
  from where the follower is and as fast as it moves, and then stays on it; it never returns `null`.
- **Engine changes it needs.** The tick composes every element before it detaches or prunes any; a call on one element
  makes every element settle what started and forget and relearn what started at or after the call's time; the search
  for a finished move's last pose starts from the last time the engine saw it return one, never from 0.

| # | Invariant | Owner | Test |
| --- | --- | --- | --- |
| E12 | `world.poseOf(element, time)` is what that element shows at `time`, and a run that follows it stays on it through the leader's re-aims, at any frame rate and in replay. | `core` engine | `poseOf` equals the written pose at sampled times; a follower with an offset sits exactly on its leader after the catch, through a re-aim, with no step above 0.5 px; two frame schedules with calls between frames give equal poses; a recorded follow replays the same; a follow loop throws from `run` and leaves nothing; a finished follower rests at the same pose on every schedule |

The catch blend of `follow` is owned by `moves`, with its unit tests.
