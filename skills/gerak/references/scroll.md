# Scroll-driven motion

Read this for anything that follows the scroll position: a progress bar, a pinned scene, parallax, sections that
reveal as they pass, a scroll-linked mask. Look each export up with `npx gerak docs <name>`; this page says which one
a need calls for and how they combine.

## Why a value and not a scroll listener

A scroll event arrives when the browser delivers it, so a listener that writes styles draws at the browser's
moments and owns the node's `transform`. Scroll as an engine value keeps the engine the one owner of every pose: the
motion starts and stops continuously, composes with hovers and clicks on the same element, and `npx gerak check` sees it.

## What the need calls for

| Need | Use |
| --- | --- |
| Progress through the whole page | `scrollValue` with no section: 0 at the top, 1 at the bottom of the scroll range |
| Progress through one section | `scrollValue(engine, { section, span: "pass" })`, 0 as it enters, 1 as it leaves |
| A pinned scene (a `position: sticky` child) | `scrollValue(engine, { section, span: "pin" })`: 0 to 1 over the stretch it stays pinned |
| A scroll area that is not the page | `scrollValue(engine, { container })` |
| A motion that plays as the number moves | `run` with `{ time: scroll.value }` on a move wrapped in `scrub` |
| A piecewise-linear map of the number (stops at 0.2, 0.6, 1) | `keyframes`, wrapped in `scrub` when a value run takes it |
| Something that fires once at a point | `scroll.cross`, a listener for each direction, not a motion |
| Smooth, lagging scroll | `engine.smooth` on the value, once |
| A second section reading the same progress | the same smoothed signal, passed as its run's `{ time }` option |
| A scroll-linked `clip-path` | a custom key: `createDomWriter({ custom })`, so it is a pose key |
| Moving the page's own scroll (a scroll to top that can be interrupted) | a custom writer that sets `window.scrollY`, fed by a value run |
| The user asked for reduced motion | `reducedMotion`; the page decides what to leave out |

## How the pieces go together

- **Units.** A run on a scroll value measures in the value's units, so `ms: 1` spans the whole travel and each stop's
  at is between 0 and 1. Wrap the move in `scrub` or scrolling back ends the run instead of playing it backwards.
- **Stops on a value run.** `scrub(keyframes, { ms: 1 })` takes `{ stops: [{ at: 0.5, to: { x: 100 } }, ...] }` as its
  params. Properties a stop leaves out hold their last value, and playing the number back down returns each one.
- **Smooth once.** Several elements read one `engine.smooth(scroll.value)` signal as `{ time: signal }`, so they all agree on
  where the scroll is; a section that smooths its own copy, or reads the page's rect itself, can switch at a
  different moment from its neighbour. Keep the raw `scroll.value` for `scroll.cross` and for reads that must not lag.
- **A clip.** `createDomWriter({ custom: { clip: (node, v) => ... } })` makes the mask a pose key whose function
  sets the `clip-path` property; a run then drives it with `keyframes` like any other key. The function gets
  undefined once when a pose stops carrying the key, so put its resting value in the element's rest pose.
- **Pointer on the same element.** A hover or a spring runs in another lane and combines with the scroll's pose,
  so a pinned title can still react to the pointer.
- **A clock run after a value run.** A spring or ease started where a scroll-driven run left off begins at the
  value's speed through the move, so the hand-over has no jump.

## What scroll does not cover

- `scrollValue` reads vertical scroll only and runs on the main thread, not on the compositor. A page that
  scrolls fast shows what is under a fixed canvas for a frame or two; `3d.md` has the details.
- Input from scroll lands at the browser's moments, so a smoothed scroll can differ by a few px between 60 and 30 fps
  in `npx gerak replay`; a time-driven motion does not. Read "Same calls, same frames" in engine.md before chasing it.
- A frame sequence or `<video>` time driven by scroll is a custom writer that draws the frame for the value; give
  it a `registerReader` if the checks should see it.
