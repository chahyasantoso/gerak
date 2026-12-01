# Session status

Current project state only. Replace stale entries rather than append history.

- **Captured:** 2026-12-01, Asia/Jakarta.

## Now

- **Branch `engine-plan`:** `plan/engine-plan.md` is complete (slices 1–7); Gap 1 (`follow`), `measure/`, CI (`.github/workflows/ci.yml`), and the folded `plan/gaps-plan.md` are open in [PR #1](https://github.com/chahyasantoso/gerak/pull/1) (`engine-plan` -> `main`) on [`chahyasantoso/gerak`](https://github.com/chahyasantoso/gerak).
- **The package:** `gerak` in `src/core`, `src/moves`, `src/dom`, `src/tools`; exports `gerak`, `gerak/moves`, `gerak/dom`; bin `gerak` with `check`, `replay` and `render`. Ships `docs/engine.md` (moves section generated from the source) and `docs/AGENTS.user.md`.
- **`core`:** the engine (elements with `id`, `world.poseOf(element, time)` with loop and horizon checks, cross-element settle/relearn with rollback on throw, deferred detach after compose, lanes with modes, order, weight and release, runs with `at`, `time`, `change` and `stop`, removal with an exit, values kept with their set times, `onCall`), the manual clock and the collecting writer. A new element gets its rest pose at once.
- **`moves`:** `springTo`, `kick`, `easeTo`, `arc`, `throwOut`, `follow`, the easing curves, the spring math, `mix`, `clamp` and `seeded`.
- **`dom`:** the frame clock and the DOM writer, which clears what a pose stops carrying.
- **`tools`:** `record` and `replay`, and the bin's `check`, `replay` and `render` (concurrent `check`/`replay` sessions, batched `virtualSession`, deterministic `beginFrame` capture, `pageerror` check, `--verify`, `--sheet`).
- **Gaps plan:** `plan/gaps-plan.md` is the consolidated active plan (Gaps 1–19, folding in motion-reel and scrollytelling gaps); Gap 1 (`follow` / `world.poseOf`) is `done` (`E12` + `follow` + replay tests green, cold review clean); Gaps 2–19 are `open` in Batches A–E.
- **Measure (`measure/`):** in-repo harness holding `briefs/jar.md`, `briefs/reel.md`, `briefs/showcase.md` (identical 22 s, 6-act, 50-part storyboard including ink line and helix), `score-jar.mjs`, `score-showcase.mjs` (verified in Chromium by `test/measure/score-showcase.test.ts`), `count.py` (Claude and Antigravity transcripts) and `results.md`.
- **Gates:** `npm run check` (`format:check`, `typecheck`, `build`, `test`) runs locally and in CI (`.github/workflows/ci.yml`); `npm run examples` passes locally (`36.1 s`).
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

- **Next session (`plan/gaps-plan.md`):** start closing the folded Gaps 2–19 (Batch A first: Gaps 6, 5, 13, 12), plus review/merge [PR #1](https://github.com/chahyasantoso/gerak/pull/1).
