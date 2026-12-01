# Measure results

Model for recorded runs: Sonnet 5.5 at medium effort. Tokens are counted by `measure/count.py` (`context at last turn + output tokens`); every run starts near `41.6k` (~`25.4k` system prompt + tool schemas, ~`16.3k` per-agent context).

## Recorded runs (Jar & Reel)

| Brief | Arm | End tokens | Turns | Tool calls | Defects |
| --- | --- | --- | --- | --- | --- |
| Jar | plain | 56.5k | 9 | 10 | 0 slot defects, 0 jumps in both scorer sessions |
| Jar | gerak, run 1 | 72.0k | 9 | 12 | 0 slot defects, 0 jumps in both scorer sessions |
| Jar | gerak, run 2 | 57.1k | 6 | 9 | 0 slot defects, 0 jumps in both scorer sessions |
| Reel | plain | 51.2k | 6 | 7 | none: 91 frames, the same bytes on a second render |
| Reel | gerak, run 1 | 58.6k | 9 | 11 | none: 91 frames, the same bytes on a second render |
| Reel | gerak, run 2 | 65.0k | 7 | 11 | none: 91 frames, the same bytes on a second render |

Run 2 of each `gerak` arm used the single shorter `docs/engine.md` (`11.2k` characters) and `docs/AGENTS.user.md`.

## Showcase (22 s, 6 acts, 50 parts)

Pending runs (brief and `measure/score-showcase.mjs` ready; awaiting run execution).
