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
| 5 | `dom` | Non-style outputs & named DOM numbers: counters, SVG `d`, `clip-path`, colour, `z-index` | CSS variables carry numbers (`--draw`); integer `z-index`, text counters, and attribute/clip morphs need manual glue | The DOM writer maps named numbers (`z` to rounded `z-index`), adds text/attribute/color recipes or helpers, and keeps custom writers composable | open |
| 6 | `dom` | SVG elements in `DomWriter`'s types | Works at runtime, but `createDomWriter()` is typed for `HTMLElement` | Type `createDomWriter<N extends Element & ElementCSSInlineStyle>()` so HTML and SVG elements need no cast | open |
| 7 | `core` | A drag's release speed | A value gives the position, not the speed it was let go at | A value keeps its last two sets, so a run started from it can read a speed | open |
| 8 | separate plan | Physics between elements: collisions, springs between parts | Not covered | Its own plan, when a brief needs it | open |
| 9 | `dom`, separate package | 3D (`Dom3dWriter` / `ThreeWriter`), rigs & IK, and compositor hand-off | `engine-plan` excluded 3D/rigs/compositor; 2.5D needs manual projection; reels lack a 3D target | CSS 3D writer (`z`, `rotateX`, `rotateY`, `perspective`) in `dom`, `ThreeWriter` in its own package; rigs/IK and compositor hand-off wait for their own plans | open |
| 10 | `moves` | Periodic and seamless-loop ambient moves | Hand-write trig and modulo wrapping per element (`Math.sin`, `% ms`) so `t = 0` matches `t = ms` | `moves` gains `oscillate` and `loop(move, { ms })` combinators | open |
| 11 | `dom` | High-frequency trails and particles (ripples, sparks, rain) | Spawning and `el.remove()` destroys DOM nodes one by one; stalls at high particle counts | Add a `Canvas2DWriter` (or pooled sprite `Writer`) so `gerak` drives particles without DOM churn | open |
| 12 | `tools` | Verifying a seamless loop in `gerak render` | Render `t = 0` and `t = ms` and compare hashes by hand | `gerak render --loop` asserts `frame-0` matches the final frame | open |
| 13 | `core` | Scheduled lane release (`el.release(lane, { ms, at? })`) | `el.run()` accepts `{ at }`, but `el.release()` always starts at `clock.now()`, forcing `rAF` polling | Add optional `at` to `ReleaseOptions` and emit/replay it in `Call` | open |
| 14 | `moves` | Bidirectional / scrubbed value-driven runs | `{ time: value }` ends permanently at the first `set` returning `null`, breaking backward scroll for `easeTo` and `arc` | Keep `core`'s single `null`-ends-run rule intact; add a clamped `scrub(move, options)` combinator in `moves` that remaps `value` cleanly without returning `null` | open |
| 15 | `moves` | Multi-chapter normalized choreography | Scrollytelling and multi-beat subjects hand-write `seg(u, a, b)` and `if/else` ranges per joint | Add `keyframes(stops)` over normalized `[0, 1]` or `[0, ms]` in `moves` | open |
| 16 | `dom` | Scroll-progress `Value` and `prefers-reduced-motion` | Every scrolled page hand-rolls `scrollY / maxScroll`, `resize`, and `matchMedia` guards | Provide a `dom` scroll-value helper wired to container/window scroll and `prefers-reduced-motion` | open |
| 17 | `tools` | Scroll verification in `gerak check` and `gerak replay` | Check scripts only validate click `bursts`; scroll-scrubbed pages skip jump detection across scroll travel | Support `scroll` steps (`0% -> 100% -> 0%`) in script schema, `gerak check`, and `gerak replay` | open |
| 18 | `core`, `moves`, `tools` | Seekable timeline, `?debug=1` scrubber, and loop without DOM teardown | `gerak` runs forward on `clock.now()`; looping reels must `el.remove()` and rebuild DOM, with no backward scrubbing | Add a `timeline` / `scene` helper (backed by `engine.value(t)` or manual-clock replay) with pause, seek, loop/reset, and debug scrubber | open |
| 19 | packaging, `tools` | Zero-build single-file browser bundle and audio/MP4 export pipeline | Bare `gerak` imports require Vite/bundler; `gerak render` stops at PNG frames without audio cue muxing | Ship a single-file browser bundle (`dist/gerak.browser.js`) for standalone `index.html` and document `ffmpeg` audio/MP4 muxing alongside `gerak render` | open |

## Recommended build order

Build only one gap (or small batch) at a time: move it to **decided** with its invariant, single owner, and failing test before editing source.

- **Batch A — Small foundations (`core`, `dom`, `tools`):** Gap 6 (`DomWriter` types), Gap 5 (`z-index` + non-style/composable `Writer` helpers), Gap 13 (`el.release(lane, { ms, at? })`), Gap 12 (`gerak render --loop`).
- **Batch B — Motion vocabulary (`moves`):** Gap 10 (`oscillate`, `loop`), Gap 4 (`along(path)` with arc-length speed and optional tangent `rotate`), Gap 14 (`scrub`), Gap 15 (`keyframes`).
- **Batch C — Scrollytelling & verification (`dom`, `tools`):** Gap 16 (scroll progress `Value` + `prefers-reduced-motion`), Gap 17 (`scroll` steps in `gerak check` / `gerak replay`).
- **Batch D — Timeline seek/loop, layout shifts, gestures, packaging (`core`, `moves`, `dom`, `tools`, packaging):** Gap 18 (seekable timeline / debug scrubber / loop without DOM teardown), Gaps 2 & 3 (layout reflow offset + page-space reading), Gap 7 (drag release speed), Gap 19 (single-file browser bundle + `ffmpeg` audio/MP4 recipe).
- **Batch E — Specialized writers & separate plans (`dom`, separate packages):** Gap 11 (`Canvas2DWriter` / pooled sprite `Writer`), Gap 9 (`Dom3dWriter` in `dom`; `ThreeWriter` as its own package; rigs/IK and compositor hand-off in separate plans), Gap 8 (inter-element physics in its own plan).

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
