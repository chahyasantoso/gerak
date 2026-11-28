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
- **The measure (slice 7), one run per arm, Sonnet 5.5 at medium effort, tokens counted from each agent's transcript
  as the jar measure counts them (context at the last turn plus its output; every run starts near 41.6k):**

  | Brief | Arm | End tokens | Turns | Tool calls | Defects |
  | --- | --- | --- | --- | --- | --- |
  | Jar | plain | 56.5k | 9 | 10 | 0 slot defects, 0 jumps in both scorer sessions |
  | Jar | gerak | 72.0k | 9 | 12 | 0 slot defects, 0 jumps in both scorer sessions |
  | Reel | plain | 51.2k | 6 | 7 | none: 91 frames, the same bytes on a second render |
  | Reel | gerak | 58.6k | 9 | 11 | none: 91 frames, the same bytes on a second render |

  - **The bar is not met:** gerak costs 15.5k more than plain on the jar and 7.4k more on the reel, with equal
    defects. The earlier gerak jar cost 135.8k.
  - **Where the gerak arms spent it:** reading the docs. On the jar, `engine.md` (12.6k characters), `moves.md`
    (5.9k), `AGENTS.md` (1.3k) and a glob that listed 16k characters of files; on the reel, `engine.md` and
    `moves.md` (17.3k) and a frame montage it looked at. The gerak jar's `main.js` is 3.5k characters against
    plain's 6.0k, and it passed its first check where plain needed three rounds; one gerak retry came from Git Bash
    rewriting `/index.html`.
  - The arms, briefs, scorer output and transcripts are in this session's scratchpad (`m/`) and transcript folder.

## Next in line

- **The owner's call on the measure:** the bar is not met. A second run, or a change aimed at the reading cost,
  waits on the owner's go.
- **The plan's pull request:** the repository has no remote yet; it opens once one exists.
