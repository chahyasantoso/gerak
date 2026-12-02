# Cookie measure: a frozen scorer, and the gerak defects it found

## Goal

A maintainer deciding whether `gerak` beats plain HTML/JS on a 3D page driven by scroll, pointer and clicks uses
this measure to compare token cost and defects of agents given the same brief (`measure/briefs/cookie.md`). The
scorer grades every arm by rules taken from the brief's text, fixed before any arm is scored.

## Decisions

### Scorer rules (`measure/score-cookie.mjs`)

Each rule comes from a sentence of the brief; nothing is tuned to an arm's output.

| Brief says | Rule |
| --- | --- |
| "nothing jumps" | A step of a tracked object's projected centre between frames is a jump when it is over 40 px and over 3 times the larger of the step before and the step after it. An object's first and last visible steps are compared with the one neighbour they have. |
| pointer turns "never jump" | The same rule on the jar's yaw per frame, with a 4° floor in place of 40 px. |
| pointer copy "settles within 600 ms" | 600 ms after the pointer leaps, the jar's yaw is within 1.5° of `12° × px`. |
| removed cookie "flies … back to the point under the − button and fades out" | It is visible on the frame after the click, its last visible point is nearer the button than its point at the click, and it is hidden or gone 700 ms after the click. |
| a script will "scroll, point and click between frames" | After each scroll the scorer waits for one real browser frame, so the page's scroll event lands before the next virtual frame. |
| settled poses, slots, tally, crumbs at rest, "every run is the same" | The checkpoints as built: exact poses within stated tolerances, slot order, tally text, crumbs resting, identical matrices in two runs. |

The scorer is frozen when its tests pass: a reference page at the brief's own speeds scores clean, and each broken
page fails its own rule — an add that snaps into its slot, an unsmoothed tilt, random crumbs, a roll turning `2·a`, a
mid-roll restart, a page that reads the scroll only in scroll events under slow frames, and a removed cookie that
vanishes on click. Each test fails without the rule it guards. A later change to a rule is a change to this plan.

### Gerak defects the measure found

| # | Invariant | Owner | Test |
| --- | --- | --- | --- |
| E44 | A timed move (`easeTo`, `keyframes`) starts a property the start pose does not carry from that property's identity — 1 for `opacity`, `scale`, `scaleX`, `scaleY`, `scaleZ`, 0 for the rest — not from its target, so `easeTo` to `opacity: 0` on an element whose pose has no `opacity` fades from 1. The keys that are 1 come from the one place lanes already read them. | `moves` | `test/moves` case that fails with the old start |
| E45 | `gerak check` and `replay` in a virtual session wait for one real browser frame after each scroll step, so a page that reads the scroll in its scroll events sees every step. | `tools` (`page.ts`) | a page reading the scroll only in scroll events, with slow frames, passes; fails with the old wait |

### Results

After the scorer is frozen and E44 and E45 are built, fresh arms run on a new `gerak` pack: 2 plain and 2 gerak,
Sonnet 5.5 medium, the brief unchanged. Each is scored once with the frozen scorer and recorded in
`measure/results.md` with the token breakdown (`count.py`). The three earlier runs are recorded as discarded: the
scorer changed after their scores were seen.

## Status

- [x] Scorer rules built and its tests pass; frozen.
- [x] E44 and E45 built with their tests.
- [x] Fresh arms (2 plain, 2 gerak) run, scored and recorded; one PR merged.
