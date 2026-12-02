# Shared brief (the library line is the only difference; <ARM> is the arm folder)

Work only inside this folder: <ARM>
Use absolute paths, or `cd` into it at the start of every shell command. Do not read or search anything outside this folder; its own `node_modules` is fine. <LIBRARY LINE>

Brief: build the motion core of **Warm Batch**, a one-page cookie shop, in this folder. A glass jar opens as the page scrolls and a cookie rises out of it; the four flavours roll past one at a time; then the shopper fills a jar with six cookies and seals it.

## Page, scene and assets

- Viewport `1280 × 720` (desktop only). The page is `5040 px` tall in three sections: `#hero` (`1440 px`), `#flavours` (`2880 px`) and `#builder` (`720 px`), so the scroll runs from `0` to `4320`. Each section's text sits in a `720 px` box pinned with `position: sticky; top: 0`, so the hero text is pinned for scroll `0–720`, the flavours text for `1440–3600`, and the builder fills the view at `4320`.
- Palette: cocoa ink `#3D2216`, oat cream `#F7F0E6` (page background), blush `#F7D7E0`, linen `#EFE7DB`. Type: `Georgia, serif` for titles, `system-ui, sans-serif` for the rest. No web fonts or other network requests.
- 3D: one Three.js canvas, `1280 × 720` at pixel ratio `1`, fixed behind the page text (`position: fixed; inset: 0; pointer-events: none`). Camera: `PerspectiveCamera(35, 1280 / 720, 0.1, 100)` at `(0, 1.4, 7)` looking at `(0, 0.8, 0)`. World units, `+Y` up, the table is the plane `y = 0`. Lights and materials are yours (glass that reads as glass).
- Models in `assets/`:
  - `warm-batch-jar.glb`: nodes `JarGlass`, `JarGasket` and `JarLid`. The base rests at `y = 0`, the rim top is at `y = 1.36`, outer radius `0.60`. `JarLid` sits at local `(0, 1.32, 0)` when shut.
  - `warm-batch-cookie.glb`: a cookie disc centred at the origin with its decorated crown facing `+Y`, radius `0.42`, thickness `0.16`.
- The jar is drawn at scale `1.5`. Each flavour tints the cookie's dough and chunks:

| # | Flavour | Tagline | Price | Surface tint | Dough | Chunks |
| --- | --- | --- | --- | --- | --- | --- |
| 0 | Brown Butter Choc Chip | Toasted milk solids, puddles of 62% dark chocolate, flaky Maldon salt. | $5.00 | `#F4E6D4` | `#C58D56` | `#3A2014` |
| 1 | Matcha White Choc | Stone-milled Uji matcha dough folded with caramelized white chocolate chunks. | $5.50 | `#E6ECE1` | `#7F9965` | `#F4EAD5` |
| 2 | Double Dark Sea Salt | Dutch-process Valrhona cocoa dough, bittersweet chunks, crisp sea salt finish. | $5.25 | `#E5D7CE` | `#4E2E20` | `#26140D` |
| 3 | Toasted Pecan Oat | Brown-sugar rolled oats, roasted buttered pecans, warm cinnamon crumb. | $5.00 | `#F2D9C2` | `#B77C49` | `#633821` |

## Motion

`smoothstep(a, b, s)` below is `0` at scroll `a`, `1` at scroll `b`, eased between. Poses tied to the scroll may trail the scroll by at most `300 ms`.

**Pointer.** `px = clientX / 1280 * 2 - 1` and `py = clientY / 720 * 2 - 1`, both `0` before the first pointer move. Everything the pointer turns follows a smoothed copy of it that settles within `600 ms` and never jumps, even when the pointer leaps from one edge to the other in one event.

1. **Hero (scroll `0–720`).** The jar stands at `(0, 0, 0)`. The lid lifts from shut to jar-local `y = 1.92` and tips back to `rotation.x = -0.35` rad over `smoothstep(0, 720)`. Cookie `0` (Brown Butter) starts inside the jar at world `(0, 0.75, 0)`, crown up, world scale `1.5`. Over `smoothstep(120, 480)` it rises to `(0, 2.6, 0.8)`. Over `smoothstep(480, 720)` it moves to `(1.8, 0.8, 0)` and grows to scale `2.4`. Over the whole of `smoothstep(120, 720)` it turns face-on, its crown toward the camera. The jar turns toward the pointer by `12° × px` about `Y` and `6° × py` about `X`; it does this in every section.
2. **Hand-off (scroll `720–1440`).** The jar slides left to `x = -6` (off screen) over `smoothstep(720, 1440)`. Cookie `0` stays where the hero left it, which is its place in the flavour row.
3. **Flavours (scroll `1440–3600`).** The four cookies stand face-on in a row at scale `2.4` (radius `1.0`), centred at `y = 0.8`, `z = 0`. Cookie `i` is at `x = 1.8 + (i - a) × 4.5`. It is turned about the view axis by `4.5 × a` radians, counter-clockwise as the viewer sees it, so the row rolls right to left without slipping. `a` is the active position. It moves toward the selected flavour (`0` to `3`) over about `720 ms`, always from where it is and how fast it moves.
   - The scroll selects flavour `k` when it enters zone `k`: scroll `[1440 + 540k, 1440 + 540(k + 1))`, with zone `0` below `1980` and zone `3` from `3060` on. Clicking dot `k` also selects flavour `k`; the latest scroll-zone change or click wins.
   - Pinned text: a `FLAVOURS` kicker, the flavour name as the title, a `0N / 04` counter, four dots and a note card holding the tagline and price. The section background cross-fades to the selected flavour's surface tint over `400 ms`.
   - The note card tilts toward the pointer in CSS 3D: `rotateY(10° × px) rotateX(-8° × py)` with an `800 px` perspective.
4. **Builder (scroll `3600–4320`).** The flavour cookies fade out over `smoothstep(3600, 4320)` while the jar slides back to `x = -1.6`. The lid stays open (jar-local `y = 1.92`, `rotation.x = -0.35`) unless the jar is sealed. On the right (`x ≥ 880`), a panel lists the four flavours, each with a `+` and a `−` button, then a `Your Jar (N)` tally and a `Seal jar` button.
   - **Slots.** Slot `k` (`0` at the bottom, `5` at the top) is centred at the jar's position plus `(0, 0.24 + 0.24k, 0)`. A jar cookie is crown up at world scale `1.5`; any fixed turn about `Y` per slot is fine.
   - **Add flavour `N`.** This works only when fewer than six cookies are in, or headed into, the jar and the jar is not sealed. A new cookie of that flavour appears at the point on the plane `z = 0` that lies under the `+` button's centre as the camera sees it. It flies on an arc (`620 ms`) that clears the rim by at least `0.3` and lands in the lowest free slot.
   - **Remove flavour `N`.** The highest-slot cookie of that flavour (one still flying in counts) flies on an arc (`560 ms`) back to the point under the `−` button and fades out. Every cookie above it moves down one slot (`220 ms`). If the jar is sealed, the lid also opens again (`480 ms`).
   - **Seal.** This works only when six cookies are in, or headed into, the jar. The lid shuts (jar-local `(0, 1.32, 0)`, no tip, `560 ms`). When it lands, twelve crumbs burst from points around the rim. They fly outward and up, fall under gravity `9.8`, bounce on the table, and come to rest on it within `2000 ms`. They stay until the jar is unsealed, then fade out over `300 ms` and are removed. The crumbs' speeds come from a fixed seed, so every run is the same.
   - The tally counts the cookies in, or headed into, slots. It changes on the click.
   - A script will click in bursts as fast as every `50 ms`, while earlier motions are still running. Every motion starts from where its object is and how fast it moves: nothing jumps, and no cookie ends in the wrong slot.

## Test hooks

A script checks the page through these:

- `window.cookie = { scene, camera }` once the models are loaded and the first frame is drawn.
- Objects in `scene`, found with `getObjectByName` or by name; no other object uses these names:
  - `jar`: the jar's root.
  - `lid`: the `JarLid` node, inside `jar`.
  - `cookie-0` to `cookie-3`: the flavour cookies; `cookie-0` is also the hero cookie.
  - `jar-cookie`: each builder cookie, with `userData.flavour` (`0–3`) and `userData.slot` (its target slot `0–5`, or `-1` while it leaves).
  - `crumb`: each crumb.
- An object counts as hidden when its `visible` or an ancestor's is `false`, or when every material on it and its descendants has `opacity` below `0.05`.
- Buttons: `<button data-part="dot-N">`, `<button data-part="add-N">`, `<button data-part="remove-N">` and `<button data-part="seal">`, with `N` from `0` to `3`. Text: `data-part="counter"` (`01 / 04`), `data-part="title"`, `data-part="tally"` (`Your Jar (N)`). The tilting card is `data-part="note"`.
- All timing comes from `requestAnimationFrame` and `performance.now()` in the page's JavaScript: no CSS animations or transitions for motion, no `setTimeout` timing, no `Math.random`. This lets a script step time frame by frame and scroll, point and click between frames.

It must run in a browser through a dev server (`npx vite` here). Check your work with the tools this folder gives you, including a run in a real browser (`playwright-core` is installed and can launch Chromium). Stop any server you start.
Write and edit files with your file tool (Write, Edit), not a shell heredoc.

You are done when the page works. Finish with a short report: the files you wrote, the page's URL path on the dev server, how you checked them, and anything you could not get working.

# Library lines

gerak arms: Read the folder's `AGENTS.md` first. It describes the motion library installed here (gerak), and you must use that library for the motion; draw the 3D with `three`.

plain arm: Use plain HTML, CSS and JavaScript for the page and `three` to draw the 3D, with no animation or UI libraries.
