# Session status

Current project state only. Replace stale entries rather than append history.

- **Captured:** 2026-11-28, Asia/Jakarta.

## Now

- **Branch `engine-plan`, slices 1 to 4 of `plan/engine-plan.md` committed, no pull request yet.**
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
- **`tools`:** `record` is built; `replay` makes no call, and the bin's commands are not built.
- **Red, failing at its own assertion:** E7 (replay writes no frames).
- **E11** and the package test are green. `npm run check` is red at `test` until `tools` lands.

## Next in line

- **Slice 3 and 4 cold reviews**, then **slice 5:** `tools` (replay, render frames, jump check from a click
  script), turning E7 green.
