# Session status

Current project state only. Replace stale entries rather than append history.

- **Captured:** 2026-12-02, Asia/Jakarta.

## Now

- **`main` (`de6f432`):** Batches A ([PR #2](https://github.com/chahyasantoso/gerak/pull/2)), B ([PR #3](https://github.com/chahyasantoso/gerak/pull/3)), C ([PR #4](https://github.com/chahyasantoso/gerak/pull/4)), D ([PR #5](https://github.com/chahyasantoso/gerak/pull/5)), E ([PR #6](https://github.com/chahyasantoso/gerak/pull/6)), F ([PR #7](https://github.com/chahyasantoso/gerak/pull/7)) and G ([PR #8](https://github.com/chahyasantoso/gerak/pull/8); invariants `E39`–`E42`) are merged, [PR #9](https://github.com/chahyasantoso/gerak/pull/9) narrowed the exhaustive-switch rule, and [PR #10](https://github.com/chahyasantoso/gerak/pull/10) added `plan/deferred-plan.md`, and [PR #11](https://github.com/chahyasantoso/gerak/pull/11) built its D1 (3D transforms on DOM elements, `E43`). [PR #12](https://github.com/chahyasantoso/gerak/pull/12) added the cookie measure (`plan/cookie-measure-plan.md`: brief, frozen scorer, results in `measure/results.md`), `easeTo` and `keyframes` starting a missing key from its identity (`E44`), and `gerak check` waiting one real frame per scroll step (`E45`).
- **The package:** `gerak` in `src/core`, `src/moves`, `src/dom`, `src/tools`; exports `gerak`, `gerak/moves`, `gerak/dom`, `gerak/three` (`createThreeWriter`, `lensOf`; `three` an optional peer dependency), and `gerak/browser` (`dist/gerak.browser.js`, every export of the three in one ES module, bundled by `esbuild` for an import map); bin `gerak` with `check`, `replay` and `render`. Ships `docs/engine.md` (moves section generated from the source) and `docs/AGENTS.user.md`.
- **`core`:** the engine (elements with `id`, `world.poseOf(element, time)` with loop and horizon checks, cross-element settle/relearn with rollback on throw, deferred detach after compose, lanes with modes, order, weight and scheduled `release(lane, { ms, at? })`, runs with `at`, `time`, `change` and `stop`, removal with an exit, values kept with their set times and a `speed` from their sets of the last 100 ms that a run taking over from a value run starts at, `engine.smooth` (a read-only `Signal` that springs after its source, worked out from the sets and the time), calls that relearn only the element they change and the elements that read others (pending segments by start time, each value's users), `engine.draw()`, value runs sleeping idle `rAF` between `set` calls, optional `Writer.flush()` on dirty ticks, a guard that drops a throwing move's run and keeps the loop running, `onCall`), `createTimeline` (a scene rebuilt on a manual clock to play, loop, pause and seek it, detaching nodes only an earlier build wrote), the manual clock and the collecting writer (`flushes`). A new element gets its rest pose at once.
- **`moves`:** `springTo`, `kick`, `easeTo`, `arc`, `throwOut`, `follow`, `oscillate`, `keyframes`, `along` with `path(d)` (SVG path data, arc-length sampling, unwrapped tangent `rotate`), the `loop` and `scrub` combinators, the easing curves, the spring math, `mix`, `clamp`, `wrap`, `seeded`, `stagger`, the `shift` move, and the 3D projection math (`project3d`, `unproject3d`, `viewSize3d`, `Lens3d`, `EULER_ORDER_3D`).
- **`dom`:** the frame clock, `createDomWriter({ custom? })` typed for HTML and SVG `DomNode`s (transform with `perspective`, `translate3d` for `depth`, `rotate`, `rotateX` and `rotateY` in `EULER_ORDER_3D` order, and the scales; opacity, `z` -> rounded `z-index`, CSS vars, exclusive custom property writers), `composeWriters()`, which clear what a pose stops carrying, `createCanvasWriter` (particles drawn on one canvas in `z` order), `scrollValue` (page, container or section; `pass` and `pin` spans; `cross`), `reducedMotion()`, `ready()`, `splitText` (letters or words, a hidden copy for assistive technology), `scrubber` (a debug bar driving a timeline), `place` (a node's layout centre without its own pose, from the page or an origin's content box), `routeWriters` and `isDomNode` and `relayout` (a DOM change that keeps each element where it was, then springs it to its new place).
- **`tools`:** `record` and `replay` (including scheduled `release` `at`), and the bin's `check`, `replay` and `render` (concurrent `check`/`replay` sessions, batched `virtualSession`, deterministic `beginFrame` capture, `pageerror` check, `--verify`, `--loop`, `--sheet`; scripts with click, hover and scroll steps, the scroll-aware jump allowance, `--sizes`, `longestGap` and `idleFrames`, and the wait for `window.__gerakReady`; every launch draws WebGL in software).
- **Gaps plan:** `plan/gaps-plan.md` is the active plan (Gaps 1–25); Gap 1 (`follow` / `world.poseOf`) and Batches A (Gaps 5, 6, 12, 13, 20, 21), B (Gaps 4, 10, 14, 15), C (Gaps 16, 17, 22, 25), D (Gaps 18, 19, 24), E (Gaps 2, 3, 7) and F (Gap 9's Three.js part) and G (Gaps 23, 11) are `done`. `plan/deferred-plan.md` holds what the gaps plan deferred or scoped out (Gap 8 among them), each with its documentation, decision and status.
- **Measure (`measure/`):** in-repo harness holding `briefs/jar.md`, `briefs/reel.md`, `briefs/showcase.md` (identical 22 s, 6-act, 50-part storyboard including ink line and helix), `score-jar.mjs`, `score-showcase.mjs` (verified in Chromium by `test/measure/score-showcase.test.ts`), `count.py` (Claude and Antigravity transcripts) and `results.md`.
- **Gates:** three tiers, split by `vitest.config.ts` projects. `npm run check` (`format:check`, `typecheck`, `build`, unit `test`; ~16 s, no browser) runs on every push and PR (`.github/workflows/ci.yml`). `npm run check:browser` (`*-browser.test.ts`, Chromium; ~90 s) runs in `browser.yml` only when `src/`, a browser test or its pages, or the build setup changes. `npm run check:measure` (`test/measure/`, ~5 min) runs in `measure.yml` only when `measure/`, `test/measure/` or `src/tools/` changes. Every spawned process in a test has a `timeout`. `npm run examples` passes locally.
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

- **Next session:** build D15 of `plan/deferred-plan.md` (`gerak check` follows Three.js objects, `E46`), then D18 (`probe` and `frame` script steps, `E47`) and D16 (the plumbing list, `engine.md` facts, `gerak docs <name>`, a cookie re-run); D17, D19 and D20 wait for their triggers.
