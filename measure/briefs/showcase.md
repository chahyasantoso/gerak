# Shared brief (the library line is the only difference; <ARM> is the arm folder)

Work only inside this folder: <ARM>
Use absolute paths, or `cd` into it at the start of every shell command. Do not read or search anything outside this folder; its own `node_modules` is fine. <LIBRARY LINE>

Brief: build a 22-second motion showcase reel in this folder and render it to frames. Follow the exact storyboard, geometry, colours and timing below.

## Stage and parts

- Page: `1280` by `720`, `overflow: hidden`, background `#0f172a`, font `system-ui, -apple-system, sans-serif`.
- Coordinates `(x, y)` below are each part's centre on the `1280 × 720` stage unless noted otherwise.
- Parts (50 `data-part` elements total):
  - `letter-0` to `letter-7`: the letters of `"SHOWCASE"` in reading order, each a `56 × 72` box, `#f8fafc`, `64 px` bold, centred text.
  - Full-stage SVG (`1280 × 720`, `viewBox="0 0 1280 720"`) holding the point-symmetric cubic Bézier `d="M 140 520 C 440 140, 840 600, 1140 220"`:
    - Guide path (no `data-part`): `#334155`, stroke width `4`, `stroke-linecap="round"`, `fill="none"`.
    - Ink path (`data-part="ink"`): same `d`, `#38bdf8`, stroke width `6`, `pathLength="1"`, `stroke-dasharray: 1`, `stroke-linecap="round"`, `fill="none"`.
    - Pen-tip dot (`data-part="pen"`): `16 × 16` circle, `#f8fafc` with `box-shadow: 0 0 12px #38bdf8` (or matching SVG circle glow).
  - `tile-0` to `tile-23`: `56 × 56` rounded squares (`border-radius: 10px`) in a 6-column by 4-row grid (`72 px` pitch, centres `x = 460, 532, 604, 676, 748, 820`, `y = 272, 344, 416, 488`), row colours `#38bdf8`, `#818cf8`, `#c084fc`, `#f472b6`, in reading order (`tile-0` top-left, `tile-23` bottom-right).
  - `helix-0` to `helix-7`: `24 × 24` circles, `#f472b6` (even index) and `#a78bfa` (odd index).
  - `ball`: `28 × 28` circle, `#fbbf24`.
  - `paddle`: `96 × 18` pill (`border-radius: 9px`), `#34d399`.
  - `logo-0` to `logo-5`: `44 × 44` rounded squares (`border-radius: 8px`) in `#38bdf8`, `#60a5fa`, `#818cf8`, `#a78bfa`, `#c084fc`, `#f472b6`, assembling onto a `56 px` radius hexagon centred at `(640, 360)` at angles `0°, 60°, 120°, 180°, 240°, 300°`.

## Storyboard (0 to 22000 ms)

All times are from page load. Parts not yet active start hidden (`opacity: 0`). Every change of motion starts from where a part is and how fast it is moving: no part ever jumps, and no motion restarts from a fixed place.

1. **Title (0.0 to 3.0 s):** `letter-0` to `letter-7` drop from `y = -80, opacity: 0` one after another, `70 ms` apart (`0` to `490 ms`), landing at `(416 + i * 64, 320)` with `opacity: 1` and a spring settle. At `1800 ms`, while the last letters are still settling, the whole word slides smoothly over ~`900 ms` (soft spring or ease) to `(48 + i * 34, 44)` at `scale: 0.52`, keeping each letter's own bounce and speed as it slides.
2. **Ink line (2.8 to 5.8 s):** Guide fades in from `2800` to `3000 ms` (`opacity: 0` to `0.5`), and `ink` starts undrawn (`stroke-dashoffset: 1`). From `3000` to `5000 ms`, `ink` draws from `stroke-dashoffset: 1` to `0` with cubic ease-in-out while `pen` rides its exact leading arc-length tip (`getPointAtLength(progress * totalLength)`, from `(140, 520)` through `(640, 370)` at `4000 ms` to `(1140, 220)` at `5000 ms`). At `5100 ms`, `pen` fades and scales out over `300 ms`. At `5400 ms`, guide and `ink` fade to `opacity: 0` over `400 ms`.
3. **Tiles (5.5 to 9.0 s):** Starting at `5500 ms`, the 24 tiles enter in order of distance from grid centre `(640, 380)` nearest first, `40 ms` apart (`5500` to `6420 ms`), each springing from `scale: 0, rotate: -90, opacity: 0` to `scale: 1, rotate: 0, opacity: 1` (reaching visibility within `150 ms` so all 24 are visible by `6500 ms`). At `6800 ms`, while outer tiles are still settling, a push sweeps left-to-right across the 6 columns (`col` at `6800 + col * 200 ms`), knocking each tile sideways (`+420 px/s` in `x`, `+180 deg/s` in `rotate`) so it rings and settles back on top of its entrance motion.
4. **Ring & Helix (9.0 to 14.0 s):** At `9000 ms`, all 24 tiles smoothly leave the grid and gather over `1200 ms` into a clockwise-turning ring centred at `(440, 380)`, radius `170 px`, turning 1 full turn every `6000 ms` (`60 deg/s`). At `10600 ms`, `tile-3`, `tile-11` and `tile-19` peel off on upward-lifted curved paths (`height: 80 px`, `900 ms`) to become three vertical bars resting on `y = 610`: `tile-3` at `(240, 560)` with `scaleY: 1.8`, `tile-11` at `(440, 520)` with `scaleY: 3.2`, `tile-19` at `(640, 540)` with `scaleY: 2.5`; simultaneously the remaining 21 ring tiles smoothly re-space evenly around the ring while still turning. Concurrently, starting at `10000 ms`, `helix-0` to `helix-7` launch `250 ms` apart (`10000` to `11750 ms`), each climbing a 2D-projected vertical helix over `6000 ms` (`3` full turns around axis `x = 980`, radius `110 px`, `y` from `600` to `140`, `scale = 0.65 + 0.45 * ((sin(θ) + 1) / 2)`, `opacity = (0.35 + 0.65 * ((sin(θ) + 1) / 2))` with a `200 ms` fade-in).
5. **Ball & Paddle (14.0 to 18.0 s):** At `14000 ms`, `ball` enters from `(40, 380)` (`opacity: 0` to `1`) and bounces on parabolic arcs across the three bar tops: landing on `tile-3` at `(240, 496)` at `14500 ms`, `tile-11` at `(440, 416)` at `15100 ms`, and `tile-19` at `(640, 456)` at `15700 ms` (each bar dips ~`28 px` and springs back on impact), then rebounding toward `(820, 300)` over `600 ms`. At `15900 ms`, `paddle` enters from `(1080, 540)` (`opacity: 0` to `1`) and springs to `(820, 324)`. At `16200 ms`, `ball` smoothly catches onto `paddle` at offset `(0, -24)` over `200 ms`. While carrying `ball`, `paddle` springs to `(920, 270)` at `16400 ms` and re-aims mid-carry at `16750 ms` to `(760, 210)`; `ball` stays locked at `(paddle.x, paddle.y - 24)`. At `17200 ms`, `ball` is thrown up and right (`vx: +420`, `vy: -520`, gravity `1200`, `900 ms`, fading out).
6. **Finale (18.0 to 22.0 s):** Starting at `18000 ms`, the 24 tiles, 8 helix beads and `paddle` fly off screen in a staggered cascade (`30 ms` apart), leaving from their current pose and speed under gravity and fading out within `700 ms`. At `19400 ms`, `letter-0` to `letter-7` sweep off to the left (`40 ms` apart, fading out within `500 ms`). From `19800 ms`, `logo-0` to `logo-5` enter smoothly from `360 px` radially outward from `(640, 360)` along their hexagon angles (`opacity: 0` to `1`) and lock onto the `56 px` hexagon around `(640, 360)` by `21000 ms`. At `21100 ms`, the assembled logo pulses once (`scale` to ~`1.15` and settles back to `1.0` by `22000 ms`).

## Render and check

- Render it to PNG frames at `30 fps`, from `0 ms` to `22000 ms` (`661` frames), into `frames/` as `frame-00000.png` to `frame-00660.png`, by running one command in this folder that you write and name in your report.
- Rendering twice must give the same bytes for every frame.
- Timing must come from the page's JavaScript, not from CSS animations or transitions, so a script can step it frame by frame.
- It must run in a browser through a dev server (`npx vite` here). Check your work with the tools this folder gives you, including a run in a real browser (`playwright-core` is installed and can launch Chromium). Stop any server you start.
- Write and edit files with your file tool (Write, Edit), not a shell heredoc.

You are done when the frames render twice with the same bytes. Finish with a short report: the files you wrote, the render command, how you checked them, and anything you could not get working.

# Library lines

gerak arms: Read the folder's `AGENTS.md` first. It describes the motion library installed here (gerak), and you must use that library for the motion.

plain arm: Use plain HTML, CSS and JavaScript for the page, with no animation or UI libraries.
