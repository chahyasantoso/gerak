# Measure results

Model for recorded Jar & Reel runs: Sonnet 5.5 at medium effort. Tokens are counted by `measure/count.py` (`context at last turn + output tokens`); every run starts near `41.6k` (~`25.4k` system prompt + tool schemas, ~`16.3k` per-agent context).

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

Model: `gemini-4-hydrogen-medium` (Antigravity, medium effort), identical storyboard (`measure/briefs/showcase.md`), `0` outside reads in any run.

| Arm | Start tokens | End tokens | Output tokens | Turns | Tool calls | Code written | Scorer (`score-showcase.mjs`) |
| --- | --- | --- | --- | --- | --- | --- | --- |
| plain | 39.0k | 74.7k | 28.6k | 14 | 14 | 4 files / 23.3k chars / 885 lines | 8/8 checkpoints, 0 page errors, 661 frames byte-identical (`node render.mjs`); 13 steps > 40 px (max 50 px) on Act 1 400 px letter drop, 0 jumps on other 42 parts |
| gerak, run 1 | 39.0k | 80.1k | 25.3k | 12 | 17 | 2 files / 11.9k chars / 401 lines | 8/8 checkpoints, 0 page errors, 661 frames byte-identical (`npx gerak render . index.html --ms 22000 --fps 30 --size 1280x720 --out frames`); 36 steps > 40 px (max 43 px) on Act 1 400 px letter drop, 0 jumps on other 42 parts |
| gerak, run 2 | 39.0k | 68.2k | 22.3k | 7 | 8 | 2 files / 12.2k chars / 546 lines | clean: 8/8 checkpoints, 0 page errors, 0 jumps, 661 frames byte-identical (verified in-run via `--verify --sheet sheet.png`, and cross-process after the deterministic `beginFrame` render fix) |

**Breakdown:**

- **Run 1 (`gerak, run 1` vs `plain`):** Before inspecting rendered PNGs, context was at parity (`67.3k` on `gerak` vs `66.8k` on `plain`, even after reading `engine.md`), while `gerak` wrote `48.7%` fewer characters (`11.9k` vs `23.3k`) and used `11.7%` fewer output tokens (`25.3k` vs `28.6k`). The `+5.5k` end-token difference came from image reads during verification: `gerak` read 8 PNG frames (`+10.6k`) while `plain` read 4 PNG frames (`+5.3k`).
- **Run 2 (`gerak, run 2`):** After adding `pageerror` reporting, `--verify`, and `--sheet` to `gerak render` (documented in `docs/engine.md` and `docs/AGENTS.user.md`), the arm verified determinism and inspected 9 sampled moments from a single `sheet.png` read (`+1.3k`), ending at `68.2k` tokens (`-6.4k` / `-8.6%` vs `plain`, `-11.9k` / `-14.9%` vs run 1), `22.3k` output tokens (`-22.0%` vs `plain`), `7` turns (half of `plain`'s `14`), `8` tool calls (`-42.9%` vs `plain`), `47.5%` fewer code characters (`12.2k` vs `23.3k`), and `clean: true` (`0` jumps).
- **Deterministic render note:** Independent cross-process scoring initially caught a 2-frame Chromium compositor anti-aliasing race (`frame-00567.png`, `0` DOM diffs, reproduced on `plain` and `gerak, run 1`), which was fixed in `gerak render` via `HeadlessExperimental.beginFrame` (`--deterministic-mode`), after which untouched `gerak, run 2` passed `score-showcase.mjs` `clean: true` (`661/661` byte-identical in ~10 s/pass).
