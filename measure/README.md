# Measure

Reproducible comparison harness between **gerak** arms and **plain** HTML/CSS/JS arms on identical briefs.

## Contents

- `briefs/jar.md` — Interactive cookie jar brief (6 cookies, overlapping add/remove/seal clicks).
- `briefs/reel.md` — 3-second title reel brief (5 letters, bar, hopping dot).
- `briefs/showcase.md` — 22-second, 6-act, 50-part motion showcase brief (Title, Ink line, Tiles & push wave, Ring & 3-bar peel + Helix, Ball bounce & paddle carry with mid-carry re-aim, Finale & logo pulse).
- `briefs/cookie.md` — Motion core of Warm Batch, a 3D cookie shop: a jar that opens on scroll, a rolling flavour row, and a six-cookie jar builder with a seal and a crumb burst; models in `assets/cookie/`.
- `score-jar.mjs` — Real-time Playwright click-burst scorer for `jar` (identical to the `agent-cost-jar-measure` scorer).
- `score-showcase.mjs` — Virtual-time Playwright scorer (`60 fps`, `0..22000 ms`) for `showcase`, checking zero page errors, zero jumps (`> 40 px`), 8 act checkpoints, and optional `--render-cmd` two-pass byte equality across 661 frames.
- `count.py` — Counts context tokens (`start`, `end`, `output`), turns and tool calls, and sums the input over every turn (uncached input, cache writes, cache reads), from Claude subagent `.jsonl` transcripts.
- `results.md` — Recorded token counts and defect results.

## Arm setup (outside this repository)

Keep each arm folder outside `gerak/` (for example in a temporary workspace) so the measured agent cannot read `gerak` source code, tests, or scorers:

1. Create an empty arm folder with `package.json` installing `vite` and `playwright-core`.
2. For a **gerak arm**: run `npm pack` in this repository, install the tarball into the arm folder (`npm install /path/to/gerak-0.0.0.tgz`), and copy `docs/AGENTS.user.md` to `<ARM>/AGENTS.md`.
3. For a **plain arm**: install only `vite` and `playwright-core` (no motion or UI libraries, no `AGENTS.md`).
4. For the **cookie** brief, both arms also install `three` (the version in this repository's `package.json`) and get `measure/assets/cookie/*.glb` copied into `<ARM>/assets/`.
5. Give each arm the exact brief text from `briefs/<name>.md`, substituting `<ARM>` and the matching `# Library lines` line.

## Running the scorers

Build `gerak` first (`npm run build`), then run from the repository root:

```bash
node measure/score-jar.mjs /path/to/arm index.html
node measure/score-showcase.mjs /path/to/arm index.html --render-cmd "npx gerak render . index.html --ms 22000 --fps 30 --size 1280x720 --out frames"
python measure/count.py /path/to/subagents <agent-id>...
```
