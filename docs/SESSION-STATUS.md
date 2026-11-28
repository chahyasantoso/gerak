# Session status

Current project state only. Replace stale entries rather than append history.

- **Captured:** 2026-11-28, Asia/Jakarta.

## Now

- **Branch `engine-plan`, slices 1 and 2 of `plan/engine-plan.md` committed, no pull request yet.**
- **The package:** `gerak` in `src/core`, `src/moves`, `src/dom`, `src/tools`; exports `gerak`, `gerak/moves`,
  `gerak/dom`; bin `gerak` (names `render | replay | check`, each not built). `npm run build` compiles `src` to
  `dist`; `npm run check` runs format check, typechecks, build and tests and stops at the first red step.
- **`core` is built:** the engine (elements, lanes with modes, order, weight and release, runs with `at`, `time`,
  `change` and `stop`, removal with an exit, values, `onCall`), the composition table, the release envelope, the
  manual clock and the collecting writer. E1–E6, E9 and E10 are green, with the clock, writer and envelope tests.
- **Built elsewhere:** `record` in `tools`, the frame clock in `dom`.
- **Inert:** `createDomWriter` writes nothing; `replay` makes no call. `moves` exports nothing.
- **Red, failing at their own assertions:** E7 (replay writes no frames) and two of the three E8 tests (the writer
  puts nothing on the node, and detaches nothing). E8's idle test is green: the engine asks no frame while idle.
- **E11** and the package test are green. `npm run check` is red at `test` until `dom` and `tools` land.

## Next in line

- **Slice 2 cold review**, then **slice 3:** `moves` (`springTo`, `easeTo`, `throwOut`, `kick`, `arc`, the easing
  curves), copying the spring and easing math from the previous repository with its tests.
