# Gaps: what the engine does not cover yet, and how each closes

## Goal

An agent or developer building interactive pages, motion reels, ambient looping scenes, or scrollytelling experiences with `gerak` uses this plan to see every capability the engine does not yet cover, how each closes, and in what order to build them. A gap is implemented only once this plan marks it **decided** with its invariant, single owner, and test.

## The gaps

| # | Layer | Gap | Today | How it closes | State |
| --- | --- | --- | --- | --- | --- |
| 1 | `core`, `moves` | One element follows, carries or attaches to another | A move can compute a leader's path itself, and loses it when the leader is re-aimed | `poseOf` and `follow` (spec below) | **done** |
| 2 | `core`, `dom` | A layout change (a list reorders, a container reflows) | A pose is an offset from layout, so the element jumps to its new place | The app tells the engine an element's layout moved by `dx, dy`; the engine adds the opposite offset to its rest and lets it settle, so the element stays put and then travels | open |
| 3 | `core`, `dom` | Reading where an element is now | `poseOf` gives its pose; its place on the page needs the DOM | Partly closed by gap 1; a page position waits on gap 2 | partly closed by 1 |
| 4 | `moves` | Paths: a cubic Bézier, an SVG path, even speed along a curve, tangent rotation | Every page hand-writes `path.getPointAtLength()`, speed mapping, and tangent angle math | `moves` gains `along(path, options)`: arc-length sampling with optional tangent `rotate`, copied with its tests from `motion5`'s path code | open |
| 5 | `dom` | Non-style outputs & named DOM numbers: counters, SVG `d`, `clip-path`, colour, `z-index` | CSS variables carry numbers (`--draw`); integer `z-index`, text counters, and attribute/clip morphs need manual glue | `createDomWriter()` maps `z` to rounded `z-index`, delegates `options.custom` property writers exclusively, and `composeWriters()` composes writers | **decided** |
| 6 | `dom` | SVG elements in `DomWriter`'s types | Works at runtime, but `createDomWriter()` is typed for `HTMLElement` | Type `createDomWriter<N extends DomNode = DomNode>()` where `DomNode = Element & ElementCSSInlineStyle` so HTML and SVG elements need no cast | **decided** |
| 7 | `core` | A drag's release speed | A value gives the position, not the speed it was let go at | A value keeps its last two sets, so a run started from it can read a speed | open |
| 8 | separate plan | Physics between elements: collisions, springs between parts | Not covered | Its own plan, when a brief needs it | open |
| 9 | `dom`, separate package | 3D (`Dom3dWriter` / `ThreeWriter`), rigs & IK, and compositor hand-off | `engine-plan` excluded 3D/rigs/compositor; 2.5D needs manual projection; reels lack a 3D target | CSS 3D writer (`z`, `rotateX`, `rotateY`, `perspective`) in `dom`, `ThreeWriter` in its own package with 3D-to-DOM slot projection (`Lens3d`, `project3d`/`unproject3d`/`viewSize3d`, `fit: "contain"`), `Object3D.visible`, `scaleZ` in `core/compose.ts`, SwiftShader WebGL in `gerak render`, and 3D/canvas continuity checks (`motion5`'s 3D projection/rotation math can be copied with its tests when decided); rigs/IK and compositor hand-off wait for their own plans | open |
| 10 | `moves` | Periodic and seamless-loop ambient moves | Hand-write trig and modulo wrapping per element (`Math.sin`, `% ms`) so `t = 0` matches `t = ms` | `moves` gains `oscillate` and `loop(move, { ms })` combinators | open |
| 11 | `dom` | High-frequency trails and particles (ripples, sparks, rain) | Spawning and `el.remove()` destroys DOM nodes one by one; stalls at high particle counts | Add a `Canvas2DWriter` (or pooled sprite `Writer`) so `gerak` drives particles without DOM churn | open |
| 12 | `tools` | Verifying a seamless loop in `gerak render` | Render `t = 0` and `t = ms` and compare hashes by hand | `gerak render --loop` / `renderPage(..., { loop: true })` asserts `frame-0` matches the final frame | **decided** |
| 13 | `core`, `tools` | Scheduled lane release (`el.release(lane, { ms, at? })`) | `el.run()` accepts `{ at }`, but `el.release()` always starts at `clock.now()`, forcing `rAF` polling | Add optional `at` to `ReleaseOptions`, emit `at` in `Call`, and replay it | **decided** |
| 14 | `moves` | Bidirectional / scrubbed value-driven runs | `{ time: value }` ends permanently at the first `set` returning `null`, breaking backward scroll for `easeTo` and `arc` | Keep `core`'s single `null`-ends-run rule intact; add a clamped `scrub(move, options)` combinator in `moves` that remaps `value` cleanly without returning `null` | open |
| 15 | `moves` | Multi-chapter normalized choreography | Scrollytelling and multi-beat subjects hand-write `seg(u, a, b)` and `if/else` ranges per joint | Add `keyframes(stops)` over normalized `[0, 1]` or `[0, ms]` in `moves` | open |
| 16 | `dom` | Scroll-progress `Value` and `prefers-reduced-motion` | Every scrolled page hand-rolls `scrollY / maxScroll`, `resize`, and `matchMedia` guards | Provide a `dom` scroll-value helper wired to container/window scroll, per-section & sticky-pin (`pinStart`/`pinEnd`) scroll ranges, scroll-threshold triggers (including reverse), and `prefers-reduced-motion` | open |
| 17 | `tools` | Scroll verification in `gerak check` and `gerak replay` | Check scripts only validate click `bursts`; scroll-scrubbed pages skip jump detection across scroll travel | Support `scroll` steps (`0% -> 100% -> 0%`), interleaved scroll + click + hover scripts (with post-scroll target resolution), multi-viewport `--sizes`, and real-clock frame-gap / idle-CPU checks in `gerak check` and `gerak replay` | open |
| 18 | `core`, `moves`, `tools` | Seekable timeline, `?debug=1` scrubber, and loop without DOM teardown | `gerak` runs forward on `clock.now()`; looping reels must `el.remove()` and rebuild DOM, with no backward scrubbing | Add a `timeline` / `scene` helper (backed by `engine.value(t)` or manual-clock replay) with pause, seek, loop/reset, and debug scrubber | open |
| 19 | packaging, `tools` | Zero-build single-file browser bundle and audio/MP4 export pipeline | Bare `gerak` imports require Vite/bundler; `gerak render` stops at PNG frames without audio cue muxing | Ship a single-file browser bundle (`dist/gerak.browser.js`) for standalone `index.html` and document `ffmpeg` audio/MP4 muxing alongside `gerak render` | open |
| 20 | `core` | Idle-loop sleep for persistent `Value`-driven runs | `moving()` returns `!ended(...)` for value runs, so non-ending scroll/scrub runs keep `rAF` spinning forever while idle | `moving()` returns `false` for value-driven runs so the loop sleeps after writing until `value.set()` wakes it | **decided** |
| 21 | `core` | Frame-end `flush?()` hook on `Writer<N>` | `Writer` exposes only `write` and `detach`, forcing `ThreeWriter` / `Canvas2DWriter` to render per node or spawn a separate `rAF` loop | Add optional `flush?()` to `Writer<N>`, invoked once at tick end whenever anything was written or detached since the last flush | **decided** |
| 22 | `dom`, `tools` | Async asset readiness gate (`ready()` / `window.__motionReady`) | `check`/`replay`/`render` wait only for `networkidle` and `document.fonts.ready`, racing GLB loading, shader compile, and WASM init | `dom` exports typed `ready(promise)` and `tools` awaits it before frame 0 | open |
| 23 | `core`, `moves` | Shared spring-smoothed input values (`scroll`, `pointer`) | `engine.value(n)` is instantaneous; sharing one spring-smoothed signal across elements needs a dummy element + `poseOf` (which value runs cannot call) | Add a shared smoothed-value helper or combinator when a brief needs it | open |
| 24 | `dom`, `moves` | DOM text splitting (`words`/`letters`) and `stagger` helper (`from: "center"`) | Kinetic headlines/wordmarks hand-split spans and compute center-out stagger offsets | Small `dom` `splitText` helper (preserving `aria-label`) and `moves` stagger timing helper | open |

## Recommended build order

Build only one gap (or small batch) at a time: move it to **decided** with its invariant, single owner, and failing test before editing source.

- **Batch A — Small foundations (`core`, `dom`, `tools`):** Gaps 20, 21, 13 (`core`/`tools`), Gaps 6, 5 (`dom`), Gap 12 (`tools`).
- **Batch B — Motion vocabulary (`moves`):** Gaps 10, 4, 14, 15.
- **Batch C — Scrollytelling, readiness & verification (`dom`, `tools`):** Gaps 16, 17, 22.
- **Batch D — Timeline seek/loop, layout shifts, gestures, text/inputs, packaging:** Gaps 18, 2, 3, 7, 23, 24, 19.
- **Batch E — Specialized writers & separate plans:** Gaps 11, 9, 8.

## Batch A: core, dom & tools foundations (decided)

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
