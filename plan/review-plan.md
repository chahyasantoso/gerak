# Review: cuts and speed-ups across `src/`, and which are left

## Goal

The owner or an agent picking the next cleanup reads this plan to see which cuts and speed-ups the December 2026
review found, which are built, which are left and what each costs. Each open pack is one pull request with
`npm run check`, the Chromium checks in GitHub CI and before-and-after numbers from `npm run bench`.

The review found that halving `src/` (about 10,870 lines) is not possible without dropping documented features:
every low and medium risk cut together saves about 560 lines (about 5%). Speed is where the gain is.

## How to read it

- **Status** is a checklist: `[x]` is done on `main`, `[ ]` is not.
- **Lines** is the net change the pack was expected to make in `src/`; a built pack gives what it made.
- **Risk** is how much of the change only the Chromium tests cover, and how far it moves documented behavior.

## Summary

| Pack | What changes | Lines | Speed | Risk | Status |
| --- | --- | --- | --- | --- | --- |
| A. Engine speed | Remember each element's pose for one frame; sort lanes once per frame | about +15 | follow chain of 60: 3.3 to 0.17 ms a frame | medium | [x] [PR #40](https://github.com/chahyasantoso/gerak/pull/40) |
| B. Move speed | Check and prepare each params object once; find a loop's end once | about +5 | springs about 20% faster, loops 2.4 times | medium | [x] [PR #41](https://github.com/chahyasantoso/gerak/pull/41) |
| C. DOM writer speed | One pass per write, skip unchanged `transform`, hoisted `scrollValue` axes (`src/dom/index.ts`, `src/dom/scroll.ts`, alongside D84's `createWriterRouter`/`addCustom`) | single-pass write (alongside D84) | fewer allocations per write; `transform` skip when unchanged | medium | [x] [PR #56](https://github.com/chahyasantoso/gerak/pull/56) (`E129`) |
| D. Check tools tidy | Shared `isRecord`, unified `drawTimes`, shared `writeSheet`, single jump tally/formatter, dead `slow` param removed | −33 across `src/tools/` (before D87's `boot.ts`) | a little faster per checked frame | low to medium | [x] [PR #56](https://github.com/chahyasantoso/gerak/pull/56) (`E130`) |
| E. Writers tidy | Shared `src/core/writer-state.ts` (0-based labels, cuts, kept places, `finiteOr`), canvas sort skip without `z`, trimmed `value.ts`/`rig/index.ts`/`scrubber.ts` | shared helper + trims | `springs 500` 0.740→0.638 ms/frame, `three lanes 200` 0.596→0.522 ms/frame, `idle draw 1000` 0.060→0.040 ms/draw, `make/kick/remove 500` 4.187→3.176 ms (others within noise) | low to medium | [x] [PR #56](https://github.com/chahyasantoso/gerak/pull/56) (`E131`) |
| F. Moves tidy | SVG path reader simplified, 2D-only arc length, one smoothstep, `shift` as a loop | −22 | none | low | [x] [PR #42](https://github.com/chahyasantoso/gerak/pull/42) |
| G. Engine tidy | One value lookup, `remove`'s arguments through one type, small repeats | −25 | none | low | [x] [PR #43](https://github.com/chahyasantoso/gerak/pull/43) |
| H. Feature cuts | Drop documented features no example uses: three.js writer (about 560), canvas writer (200), rig (169), scrubber (71), relayout (118), `routeWriters` | up to about −1,100 | none | high: breaks the docs' promises | owner's call |

## Decisions

### Left out of built packs

- **Reusing a move's result when the engine asks whether it still moves (A).** It broke `E23` in
  `test/core/throw.test.ts`, which pins that a throwing move drops only its own run and keeps the engine alive.
- **One Hermite for `arc` and smooth keyframes (F).** `arc` computes `u ** 3` and keyframes `u * u * u`; in V8 these
  differ in the last bits for about a quarter of values, so sharing one would move `arc`'s output.
- **One spring option check for `smooth` and the spring moves (F).** The two throw different messages that callers
  and tests read, and `core` would import from `moves`.
- **One first-error collector for `draw`, `set` and crossings (G).** A shared helper costs about as many lines as it
  saves.

### Open packs

- Only Pack H remains open; it is the owner's call. Each cut in H removes a documented feature and is built only if the
  owner drops that feature.

### Found on the way, not cuts

- [x] Fixed (`E131`): DOM, canvas and Three.js writers share `src/core/writer-state.ts` and all number labels from `0`.
- [x] Fixed (`E130`): `loaded()` formats the configured `readyTimeoutMs` (default 15 s) instead of hardcoding `15 s`.
- [x] Fixed (`E131`): Three.js writer drops non-finite rotations (`rotate`, `rotateX`, `rotateY`) via `finiteOr`, matching DOM.

## Invariants for C, D, E and the three fixes

| # | Invariant | Owner | Test |
| --- | --- | --- | --- |
| E129 | `createDomWriter` produces identical inline styles, CSS transforms, custom writes and clears in a single pass, skipping redundant `style.transform` writes when unchanged; `scrollValue` resolves axis accessors once rather than per scroll event. | `dom` (`index.ts`, `scroll.ts`) | `test/dom/e8-dom-browser.test.ts`, `test/dom/css-transform.test.ts`, `test/dom/scroll-browser.test.ts` |
| E130 | Check tools share one `isRecord`, one in-page draw-and-read path, one contact-sheet writer and one motion jump tally/formatter; `loaded()` reports the actual configured `readyTimeoutMs` when ready promises time out. | `tools` (`finding.ts`, `page.ts`, `commands.ts`, `motion-findings.ts`) | `test/tools/script.test.ts`, `test/tools/render-browser.test.ts` |
| E131 | DOM, canvas and Three.js writers share one owner for 0-based `#n` labels, cut counters, kept places and `finiteOr`; canvas skips sorting when no entry has non-zero `z` and order is intact; Three.js drops non-finite rotations (`rotate`, `rotateX`, `rotateY`) as DOM does. | `core` (`writer-state.ts`), `dom`, `three` | `test/dom/canvas-reader.test.ts`, `test/dom/canvas-browser.test.ts`, `test/three/writer.test.ts`, `test/tools/three-browser.test.ts` |

### Behavior B changed

- A params object edited in place after `run` keeps its old meaning; `run.change` with a new object is the way to
  change a run, as `engine.md` states.
