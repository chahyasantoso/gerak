# Session status

Current project state only. Replace stale entries rather than append history.

- **Captured:** 2026-12-01, Asia/Jakarta.

## Now

- **Branch `batch-e` (from `main`):** Batches A ([PR #2](https://github.com/chahyasantoso/gerak/pull/2)), B ([PR #3](https://github.com/chahyasantoso/gerak/pull/3)), C ([PR #4](https://github.com/chahyasantoso/gerak/pull/4)) and D ([PR #5](https://github.com/chahyasantoso/gerak/pull/5)) are merged to `main` (`90d65b3`). Branch `batch-e` completed Batch E (Gaps 3, 2, 7; invariants `E32`–`E34`) and tracks the `bang-motion`, `landscape`, `stickman-scene` and `stickman-scroll` examples; not yet merged.
- **The package:** `gerak` in `src/core`, `src/moves`, `src/dom`, `src/tools`; exports `gerak`, `gerak/moves`, `gerak/dom`, and `gerak/browser` (`dist/gerak.browser.js`, every export of the three in one ES module, bundled by `esbuild` for an import map); bin `gerak` with `check`, `replay` and `render`. Ships `docs/engine.md` (moves section generated from the source) and `docs/AGENTS.user.md`.
- **`core`:** the engine (elements with `id`, `world.poseOf(element, time)` with loop and horizon checks, cross-element settle/relearn with rollback on throw, deferred detach after compose, lanes with modes, order, weight and scheduled `release(lane, { ms, at? })`, runs with `at`, `time`, `change` and `stop`, removal with an exit, values kept with their set times and a `speed` from their sets of the last 100 ms that a run taking over from a value run starts at, `engine.draw()`, value runs sleeping idle `rAF` between `set` calls, optional `Writer.flush()` on dirty ticks, a guard that drops a throwing move's run and keeps the loop running, `onCall`), `createTimeline` (a scene rebuilt on a manual clock to play, loop, pause and seek it, detaching nodes only an earlier build wrote), the manual clock and the collecting writer (`flushes`). A new element gets its rest pose at once.
- **`moves`:** `springTo`, `kick`, `easeTo`, `arc`, `throwOut`, `follow`, `oscillate`, `keyframes`, `along` with `path(d)` (SVG path data, arc-length sampling, unwrapped tangent `rotate`), the `loop` and `scrub` combinators, the easing curves, the spring math, `mix`, `clamp`, `wrap`, `seeded`, `stagger` and the `shift` move.
- **`dom`:** the frame clock, `createDomWriter({ custom? })` typed for HTML and SVG `DomNode`s (transform, opacity, `z` -> rounded `z-index`, CSS vars, exclusive custom property writers), `composeWriters()`, which clear what a pose stops carrying, `scrollValue` (page, container or section; `pass` and `pin` spans; `cross`), `reducedMotion()`, `ready()`, `splitText` (letters or words, a hidden copy for assistive technology), `scrubber` (a debug bar driving a timeline), `place` (a node's layout centre without its own pose) and `relayout` (a DOM change that keeps each element where it was, then springs it to its new place).
- **`tools`:** `record` and `replay` (including scheduled `release` `at`), and the bin's `check`, `replay` and `render` (concurrent `check`/`replay` sessions, batched `virtualSession`, deterministic `beginFrame` capture, `pageerror` check, `--verify`, `--loop`, `--sheet`; scripts with click, hover and scroll steps, the scroll-aware jump allowance, `--sizes`, `longestGap` and `idleFrames`, and the wait for `window.__gerakReady`).
- **Gaps plan:** `plan/gaps-plan.md` is the active plan (Gaps 1–25); Gap 1 (`follow` / `world.poseOf`) and Batches A (Gaps 5, 6, 12, 13, 20, 21), B (Gaps 4, 10, 14, 15), C (Gaps 16, 17, 22, 25), D (Gaps 18, 19, 24) and E (Gaps 2, 3, 7) are `done`; Gaps 8, 9, 11 and 23 are `open` in Batch F.
- **Measure (`measure/`):** in-repo harness holding `briefs/jar.md`, `briefs/reel.md`, `briefs/showcase.md` (identical 22 s, 6-act, 50-part storyboard including ink line and helix), `score-jar.mjs`, `score-showcase.mjs` (verified in Chromium by `test/measure/score-showcase.test.ts`), `count.py` (Claude and Antigravity transcripts) and `results.md`.
- **Gates:** `npm run check` (`format:check`, `typecheck`, `build`, `test`) runs locally and in CI (`.github/workflows/ci.yml`); `npm run examples` passes locally.
- **Recorded runs (Jar & Reel, Sonnet 5.5 at medium effort; start context ~41.6k):**

  | Brief | Arm | End tokens | Turns | Tool calls | Defects |
  | --- | --- | --- | --- | --- | --- |
  | Jar | plain | 56.5k | 9 | 10 | 0 slot defects, 0 jumps in both scorer sessions |
  | Jar | gerak, run 1 | 72.0k | 9 | 12 | 0 slot defects, 0 jumps in both scorer sessions |
  | Jar | gerak, run 2 | 57.1k | 6 | 9 | 0 slot defects, 0 jumps in both scorer sessions |
  | Reel | plain | 51.2k | 6 | 7 | none: 91 frames, the same bytes on a second render |
  | Reel | gerak, run 1 | 58.6k | 9 | 11 | none: 91 frames, the same bytes on a second render |
  | Reel | gerak, run 2 | 65.0k | 7 | 11 | none: 91 frames, the same bytes on a second render |

- **Showcase (`gemini-4-hydrogen-medium`; start context 39.0k):**

  | Arm | End tokens | Output tokens | Turns | Tool calls | Code | Scorer (`score-showcase.mjs`) |
  | --- | --- | --- | --- | --- | --- | --- |
  | plain | 74.7k | 28.6k | 14 | 14 | 23.3k chars (4 files) | 8/8 checkpoints, 0 page errors, 661 frames byte-identical; 13 steps > 40 px (max 50 px) on Act 1 letter drop |
  | gerak, run 1 | 80.1k | 25.3k | 12 | 17 | 11.9k chars (2 files) | 8/8 checkpoints, 0 page errors, 661 frames byte-identical; 36 steps > 40 px (max 43 px) on Act 1 letter drop |
  | gerak, run 2 | 68.2k | 22.3k | 7 | 8 | 12.2k chars (2 files) | clean: 8/8 checkpoints, 0 page errors, 0 jumps, 661 frames byte-identical |

  After adding `pageerror` checks, `--verify`, `--sheet`, and deterministic `beginFrame` capture to `gerak render`, `gerak, run 2` finished with a single `sheet.png` read (`+1.3k`), winning on end tokens (`68.2k` vs `74.7k` plain, `80.1k` run 1), output (`22.3k`), turns (`7` vs `14`), tool calls (`8` vs `14`), and `clean: true`.

## Next in line

- **Next session (`plan/gaps-plan.md`):** merge `batch-e`, then decide Batch F (Gaps 11, 9, 8; 23 when a brief needs it).
