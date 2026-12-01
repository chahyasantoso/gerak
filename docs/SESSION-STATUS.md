# Session status

Current project state only. Replace stale entries rather than append history.

- **Captured:** 2026-12-01, Asia/Jakarta.

## Now

- **Branch `engine-plan`:** slices 1 to 7 of `plan/engine-plan.md`, Gap 1 (`follow`) of `plan/gaps-plan.md` and the `measure/` harness committed; no pull request yet.
- **The package:** `gerak` in `src/core`, `src/moves`, `src/dom`, `src/tools`; exports `gerak`, `gerak/moves`, `gerak/dom`; bin `gerak` with `check`, `replay` and `render`. Ships `docs/engine.md` (moves section generated from the source) and `docs/AGENTS.user.md`.
- **`core`:** the engine (elements with `id`, `world.poseOf(element, time)` with loop and horizon checks, cross-element settle/relearn with rollback on throw, deferred detach after compose, lanes with modes, order, weight and release, runs with `at`, `time`, `change` and `stop`, removal with an exit, values kept with their set times, `onCall`), the manual clock and the collecting writer. A new element gets its rest pose at once.
- **`moves`:** `springTo`, `kick`, `easeTo`, `arc`, `throwOut`, `follow`, the easing curves, the spring math, `mix`, `clamp` and `seeded`.
- **`dom`:** the frame clock and the DOM writer, which clears what a pose stops carrying.
- **`tools`:** `record` and `replay`, and the bin's `check`, `replay` and `render`.
- **Gaps plan:** `plan/gaps-plan.md` tracks Gaps 1–12; Gap 1 (`follow` / `world.poseOf`) is implemented and verified (E12 + `follow` + replay tests green, cold review clean); Gaps 2–12 remain open.
- **Measure (`measure/`):** in-repo harness holding `briefs/jar.md`, `briefs/reel.md`, `briefs/showcase.md` (identical 22 s, 6-act, 50-part storyboard including ink line and helix), `score-jar.mjs`, `score-showcase.mjs` (verified in Chromium by `test/measure/score-showcase.test.ts`), `count.py` (Claude and Antigravity transcripts) and `results.md`.
- **Gates:** `npm run check` (`format:check`, `typecheck`, `build`, `test`) and `npm run examples` (jar and reel check and replay in Chromium) pass.
- **Recorded runs (Jar & Reel, Sonnet 5.5 at medium effort; start context ~41.6k):**

  | Brief | Arm | End tokens | Turns | Tool calls | Defects |
  | --- | --- | --- | --- | --- | --- |
  | Jar | plain | 56.5k | 9 | 10 | 0 slot defects, 0 jumps in both scorer sessions |
  | Jar | gerak, run 1 | 72.0k | 9 | 12 | 0 slot defects, 0 jumps in both scorer sessions |
  | Jar | gerak, run 2 | 57.1k | 6 | 9 | 0 slot defects, 0 jumps in both scorer sessions |
  | Reel | plain | 51.2k | 6 | 7 | none: 91 frames, the same bytes on a second render |
  | Reel | gerak, run 1 | 58.6k | 9 | 11 | none: 91 frames, the same bytes on a second render |
  | Reel | gerak, run 2 | 65.0k | 7 | 11 | none: 91 frames, the same bytes on a second render |

- **Showcase Run 1 (`gemini-4-hydrogen-medium`, 1 run per arm; start context 39.0k):**

  | Arm | End tokens | Output tokens | Turns | Tool calls | Code | Scorer (`score-showcase.mjs`) |
  | --- | --- | --- | --- | --- | --- | --- |
  | plain | 74.7k | 28.6k | 14 | 14 | 23.3k chars (4 files) | 8/8 checkpoints, 0 page errors, 661 frames byte-identical; 13 steps > 40 px (max 50 px) on Act 1 letter drop |
  | gerak | 80.1k | 25.3k | 12 | 17 | 11.9k chars (2 files) | 8/8 checkpoints, 0 page errors, 661 frames byte-identical; 36 steps > 40 px (max 43 px) on Act 1 letter drop |

  Before PNG frame reads, context sat at parity (`67.3k` gerak vs `66.8k` plain) with half the code written on `gerak`; the `+5.5k` end-token gap came from `gerak` reading 8 PNG frames (`+10.6k`) vs 4 on `plain` (`+5.3k`).

## Next in line

- **The owner's call on the measure:** decide on follow-up Showcase runs (e.g., 3-run median, PNG-viewing guidance, or Act 1 drop jump limit).
- **The plan's pull request:** the repository has no remote yet; it opens once one exists.
