# Session status

Current project state only. Replace stale entries rather than append history.

- **Captured:** 2026-11-28, Asia/Jakarta.

## Now

- **Branch `engine-plan`, slices 1 to 6 of `plan/engine-plan.md` committed, no pull request yet.**
- **The package:** `gerak` in `src/core`, `src/moves`, `src/dom`, `src/tools`; exports `gerak`, `gerak/moves`,
  `gerak/dom`; bin `gerak` with `check`, `replay` and `render`. It ships `docs/engine.md` (11.2k characters, its moves
  section generated from the source) and `docs/AGENTS.user.md`, which names it as the only document and names the
  one check that is enough for each kind of page.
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
- **Every slice from 1 to 6 has had its cold review, with its findings fixed and tested.**
- **The measure (slice 7), Sonnet 5.5 at medium effort, tokens counted from each agent's transcript as the jar
  measure counts them (context at the last turn plus its output). Every run starts near 41.6k: about 25.4k of
  Claude Code's system prompt and tool definitions, and 16.3k of per-agent context (skills listing, instructions,
  agent and tool listings), the same for every arm. Run 2 of each gerak arm used the one shorter `engine.md` and
  the user `AGENTS.md` that names it as the only document and names the one check.**

  | Brief | Arm | End tokens | Turns | Tool calls | Defects |
  | --- | --- | --- | --- | --- | --- |
  | Jar | plain | 56.5k | 9 | 10 | 0 slot defects, 0 jumps in both scorer sessions |
  | Jar | gerak, run 1 | 72.0k | 9 | 12 | 0 slot defects, 0 jumps in both scorer sessions |
  | Jar | gerak, run 2 | 57.1k | 6 | 9 | 0 slot defects, 0 jumps in both scorer sessions |
  | Reel | plain | 51.2k | 6 | 7 | none: 91 frames, the same bytes on a second render |
  | Reel | gerak, run 1 | 58.6k | 9 | 11 | none: 91 frames, the same bytes on a second render |
  | Reel | gerak, run 2 | 65.0k | 7 | 11 | none: 91 frames, the same bytes on a second render |

  - **The bar is not met on the reel, and the jar sits within 1%:** run 2 of the jar costs 0.6k more than plain,
    in fewer turns, with equal defects; the reel costs 13.8k more. The earlier gerak jar cost 135.8k.
  - **Where run 2 spent it:** the docs read fell from 19.8k characters to 12.4k (`engine.md` and `AGENTS.md`). The
    reel run's first look at its folder was `Glob '*'`, which matches at every depth and listed 16.2k characters of
    `node_modules`, and it then viewed two frames; the jar run made no glob but still wrote one probe script beside
    `gerak check`. One run per arm swings by several thousand tokens on calls like these.
  - The arms, briefs, scorer output and transcripts are in this session's scratchpad (`m/`) and transcript folder.

## Next in line

- **The owner's call on the measure:** the jar is at parity and the reel is not; any further change or run waits
  on the owner's go.
- **The plan's pull request:** the repository has no remote yet; it opens once one exists.
