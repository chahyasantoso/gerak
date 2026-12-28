# First input: 3D that loads later, a swap nobody sees, and what the first touch costs

## Goal

Someone who builds a public page with Three.js opens it with a picture, loads the scene on the visitor's first input, and
swaps one for the other with no visible change. The skill says to do that before making the scene simpler, a whole
example shows it, and `gerak check --real --diagnostics` says what the first input costs.

The round comes from the DDC / RODA page's second speed pass (`plan/deferred-plan.md`, D89–D92), decided on 2026-12-28.

## Decisions

### F1: what the first input costs (D92)

Under `gerak check --real --diagnostics`, `diagnostics.real.firstInput` holds `{ quiet, longTasks, transfer }`, the last
two in the shapes of `real.boot`. `src/tools/boot.ts` owns the probe and its two summaries; `realSession`
(`src/tools/page.ts`) owns when it starts and ends.

- **Start:** just before the script's first click, hover, drag, key or scroll step. Only tasks and loads that begin after it
  count.
- **End:** once that step's burst has settled and the page has had 500 ms with no long task, no load under way and none
  just finished. After 10 s more it ends anyway, with `quiet: false`.
- **Left out** when the script has no input, or when the page navigated away.
- **The session around it:** `idleFrames` is read before the wait. The next burst starts after it, so that burst's input is
  not counted; the wait's own frames stay in `real.spans`.
- **Information only:** it never decides `clean`.
- **No screenshots:** taking them in the real session would change the times it measures. `frame` steps and `--sheet` show
  the page's looks.

### F2: load 3D later before making it simpler (D89)

"Boot budget" in `skills/gerak/references/3d.md` is an ordered list: load 3D on the first input; simplify only what has to be
live in the first frame. `phone.md` and `docs/engine.md` ("On a phone") point the same way.

### F3: a picture that stands in for 3D (D90)

Guidance and a whole example in `3d.md`, and no API: the page alone knows its scale, its loading and its opening move.

- The lens is plain numbers both stages import, since `lensOf` brings Three.js into the first load.
- The picture's CSS box is whole px and a pose `scale` sizes it, since a browser rounds a box and not a transform.
- The scene is checked on the page's direct path (`index.html#coin`, with `ready`), since virtual time does not wait for a
  load that starts after the first input.

### F4: a shadow under an object that fades (D91)

A documented fact, with material settings that keep the shadow under the object. `createThreeWriter` stays as it is: keeping a
faded object see-through at `opacity: 1` would undo `E126` and cause sorting faults of its own.

## Invariants

| # | Invariant | Owner | Test |
| --- | --- | --- | --- |
| E132 | `gerak check --real --diagnostics` reports the long tasks and loads that start after the script's first input in `diagnostics.real.firstInput` and not in `real.boot`, says when the page never went quiet, leaves the field out without an input, and never affects `clean`. | `tools` (`boot.ts`, `page.ts`) | `test/tools/boot.test.ts`, `test/tools/check-first-input-browser.test.ts` |
| E133 | A see-through shadow with `depthTest: false` changes sides with an opaque object as its opacity leaves and returns to `1`; with the documented blending it is always under it. | `docs`, `skills/` | `test/tools/three-browser.test.ts` |
| E134 | The picture example loads no Three.js before the first input, and draws the same before and after the swap. | `skills/` | `test/tools/skill-examples-browser.test.ts` |
| E135 | A bundle with `createWriterRouter`, `project3d`, `unproject3d` and `viewSize3d` has no Three.js in it. | `moves`, `dom` | `test/repo/bundle.test.ts` |

## Status

- [x] F1: `diagnostics.real.firstInput` (D92); E132.
- [x] F2: the order of the boot budget (D89).
- [x] F3: the picture example (D90); E134, E135.
- [x] F4: the shadow note and its test (D91); E133.
