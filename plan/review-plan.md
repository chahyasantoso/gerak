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
| C. DOM writer speed | One pass per write, no throwaway arrays, skip an unchanged transform string, no new objects per scroll event | about −20 | fewer allocations per write (about 20 down to 8 for 4 keys) | medium | [ ] |
| D. Check tools tidy | One in-page draw-and-read, shared sheet writing, one jump tally and message formatter, dead parameters out, one `isRecord` | about −300 | a little faster per checked frame | low to medium | [ ] |
| E. Writers tidy | One owner for cut counters, labels and kept places across DOM, canvas and three.js; `value.ts`, rig and canvas trimmed; style blocks as `cssText` | about −130 | canvas skips its sort when nothing has a `z` | low to medium | [ ] |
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

- C, D and E touch code only the Chromium tests cover, so GitHub CI is their real check. C's gain needs a browser
  benchmark to measure; `npm run bench` drives the engine with a writer that does nothing.
- H is not a cleanup: each cut removes a documented feature, and is built only if the owner drops that feature.

### Found on the way, not cuts

- E fixes a two-owner defect: the three.js writer numbers labels from 1 while DOM and canvas start at 0.
- The page check says "did not settle in 15 s" even when a different timeout is set.
- The three.js writer lets a non-finite rotation through as `NaN`, while the DOM writer drops it.

### Behavior B changed

- A params object edited in place after `run` keeps its old meaning; `run.change` with a new object is the way to
  change a run, as `engine.md` states.
