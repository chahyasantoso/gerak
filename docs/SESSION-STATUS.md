# Session status

Current project state only. Replace stale entries rather than append history.

- **Captured:** 2026-11-28, Asia/Jakarta.

## Now

- **Branch `engine-plan`, slices 1 to 5 of `plan/engine-plan.md` committed, no pull request yet.** Slice 5's
  last condition, the jar page checking clean, waits on slice 6.
- **The package:** `gerak` in `src/core`, `src/moves`, `src/dom`, `src/tools`; exports `gerak`, `gerak/moves`,
  `gerak/dom`; bin `gerak` (names `render | replay | check`, each not built). `npm run build` compiles `src` to
  `dist`; `npm run check` runs format check, typechecks, build and tests and stops at the first red step.
- **`core` is built:** the engine (elements, lanes with modes, order, weight and release, runs with `at`, `time`,
  `change` and `stop`, removal with an exit, values, `onCall`), the composition table, the release envelope, the
  manual clock and the collecting writer. E1–E6, E9 and E10 are green, with the clock, writer and envelope tests,
  calls between frames, `onCall`, start-time rules, and bounded cost per frame. Values keep their set times.
- **`moves` is built:** `springTo`, `kick`, `easeTo`, `arc`, `throwOut`, the easing curves, the spring math, `mix`,
  `clamp` and `seeded`, the math copied from the previous repository with its tests; each move has unit tests.
- **`dom` is built:** the frame clock and the DOM writer (one `transform` in translate, rotate, scale order,
  `opacity`, other numbers as `--name`, `detach` removes the node). E8 is green in Chromium.
- **`tools` is built:** `record` and `replay` (E7 green), and the bin: `gerak check` (a click script played slow
  and overlapping in Chromium, reporting jumps and settled places), `gerak replay` (virtual time at 60 and 30 fps,
  every shared frame compared) and `gerak render` (virtual time, one PNG per frame), with tests on fixture pages.
- **`npm run check` is green:** E1–E11, the package test and every unit test.

## Next in line

- **Slice 5 cold review**, then **slice 6:** `engine.md`, the `moves` reference, the `AGENTS.md` a user's project
  gets, and the jar and reel written by hand, both checking clean.
