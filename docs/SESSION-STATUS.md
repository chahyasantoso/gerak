# Session status

Current project state only. Replace stale entries rather than append history.

- **Captured:** 2026-11-28, Asia/Jakarta.

## Now

- **Branch `engine-plan`, slices 1 to 6 of `plan/engine-plan.md` committed, no pull request yet.**
- **The package:** `gerak` in `src/core`, `src/moves`, `src/dom`, `src/tools`; exports `gerak`, `gerak/moves`,
  `gerak/dom`; bin `gerak` with `check`, `replay` and `render`. It ships `docs/engine.md`, `docs/moves.md` and
  `docs/AGENTS.user.md`.
- **`core`:** the engine (elements, lanes with modes, order, weight and release, runs with `at`, `time`, `change`
  and `stop`, removal with an exit, values kept with their set times, `onCall`), the manual clock and the
  collecting writer. A new element gets its rest pose at once.
- **`moves`:** `springTo`, `kick`, `easeTo`, `arc`, `throwOut`, the easing curves, the spring math, `mix`, `clamp`
  and `seeded`.
- **`dom`:** the frame clock and the DOM writer, which clears what a pose stops carrying.
- **`tools`:** `record` and `replay`, and the bin's `check` (a click script played slow and overlapping in
  Chromium), `replay` (virtual time at 60 and 30 fps) and `render` (virtual time, one PNG per frame).
- **Gates:** `npm run check` is green (E1–E11, the package test, the reference test and every unit test).
  `npm run examples` is green: the jar and the reel check and replay clean. The jar measure's own scorer
  (`agent-cost-jar-measure/harness/score.mjs`) rates the hand-written jar at 0 slot defects and 0 jumps in both
  sessions.
- **Every slice from 1 to 5 has had its cold review, with its findings fixed and tested.**

## Next in line

- **Slice 6 cold review**, then **slice 7:** the measure (the jar brief on the engine arm and the plain arm, and
  the reel), with every count in the pull request.
