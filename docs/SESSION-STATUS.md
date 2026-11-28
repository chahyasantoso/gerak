# Session status

Current project state only. Replace stale entries rather than append history.

- **Captured:** 2026-11-28, Asia/Jakarta.

## Now

- **Branch `engine-plan`, slice 1 of `plan/engine-plan.md` committed, no pull request yet.**
- **The package:** `gerak` in `src/core`, `src/moves`, `src/dom`, `src/tools`; exports `gerak`, `gerak/moves`,
  `gerak/dom`; bin `gerak` (names `render | replay | check`, each not built). `npm run build` compiles `src` to
  `dist`; `npm run check` runs format check, typechecks, build and tests and stops at the first red step.
- **Built:** the public types, the manual clock and the collecting writer (with their tests), `record` in `tools`,
  and the frame clock in `dom`.
- **Inert:** `createEngine` accepts every call and moves nothing; `createDomWriter` writes nothing; `replay` makes no
  call. `moves` exports nothing.
- **Tests:** E1–E10 (22 tests) are written and red, each failing at its own presence assertion against the inert engine. E11
  (core and moves compile without DOM or ambient types, and import only core and moves) is green, and goes red on a
  `document` reference, a `../dom` import or a `node:` import. The package test (exports load in Node, a user's file
  typechecks against `dist`, the bin runs) is green. `npm run check` is red at `test` until the slices that build
  the engine, `dom` and `tools` land.

## Next in line

- **Slice 2:** the `core` engine, turning E1–E6, E9 and E10 green. Slice 1's cold review is done and its fixes are
  committed.
