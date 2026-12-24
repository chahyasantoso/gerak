# Scroll-driven motion

Read this for anything that follows the scroll position: a progress bar, a pinned scene, parallax, sections that
reveal as they pass, a scroll-linked mask. Look each export up with `npx gerak docs <name>`; this page says which one
a need calls for and how they combine. The engine.md section "Scroll" (and "Values") has the rules.

## Why a value and not a scroll listener

A scroll event arrives when the browser delivers it, so a listener that writes styles draws at the browser's
moments and owns the node's `transform`. Scroll as an engine value keeps the engine the one owner of every pose: the
motion starts and stops continuously, composes with hovers and clicks on the same element, and `npx gerak check` sees
it.

## What the need calls for

| Need | Use |
| --- | --- |
| Progress through the whole page | `scrollValue` with no section: 0 at the top, 1 at the bottom of the scroll range |
| Progress through one section | `scrollValue(engine, { section, span: "pass" })`, 0 as it enters, 1 as it leaves |
| A pinned scene (a `position: sticky` child) | `scrollValue(engine, { section, span: "pin" })`: 0 to 1 over the stretch it stays pinned |
| A scroll area that is not the page | `scrollValue(engine, { container })` |
| A motion that plays as the number moves | `run` with `{ time: scroll.value }` on a move, wrapped in `scrub` when it can end inside the range |
| Parallax | a move that returns a pose proportional to the number, run with `{ time: signal }` |
| A pinned object that must stay on its slot when the window resizes | a container the page places on the slot; the engine moves the object inside it: engine.md "Layout", A layout that changes with the window |
| A piecewise-linear map of the number | `keyframes` with stops from 0 to 1; wrap it in `scrub` only if a stop ends before 1 |
| Something that fires once at a point | `scroll.cross(at, listener)`: one listener, called with "forward" or "back"; `engine.cross` does the same on any value, including one a motion module owns |
| Smooth, lagging scroll | `engine.smooth` on the value, once |
| Smooth scroll like Lenis on a page whose layers are fixed and drawn from poses | `engine.smooth` on the scroll value: damping is critical at 2·√stiffness, `{ stiffness: 90, damping: 19 }` rests in about 0.7 s; does not cover a page whose own content scrolls natively |
| Back-to-top or anchor jump on a smoothed scroll | `value.set(v, { jump: true })`: every smoothed follower lands on the target at speed 0 and marks its elements as a cut |
| A second section reading the same progress | the same smoothed signal, passed as its run's `{ time }` option |
| A scroll-linked `clip-path` | a custom key: `createDomWriter({ custom })`, so the mask is a pose key |
| Moving the page's own scroll (a scroll to top that can be interrupted) | a custom writer whose write calls `window.scrollTo`, fed by a run; `window.scrollY` is read-only |
| The visitor asked for reduced motion | nothing here: `obeyReducedMotion` leaves what the scroll drives and lands a smoothed scroll at once; [reduced-motion.md](reduced-motion.md) |

## How the pieces go together

- **Units.** A run on a scroll value measures in the value's units, so `ms: 1` spans the whole travel and a stop's
  position is between 0 and 1. A move that can end inside the range (`easeTo`, `arc`) needs `scrub`, or scrolling
  back ends the run instead of playing it backwards; `keyframes` with stops up to 1 and a move that always returns a
  pose do not.
- **Smooth once.** Several elements read one `engine.smooth(scroll.value)` signal as `{ time: signal }`, so they all
  agree on where the scroll is; a section that smooths its own copy, or reads the page's rect itself, can switch at
  a different moment from its neighbour. Keep the raw `scroll.value` for `scroll.cross` and for reads that must not
  lag.
- **A custom key** takes the pose's number like any other; the rules for when its function is called are in
  engine.md "Pose" (`createDomWriter`).
- **Pointer on the same element.** A hover or a spring runs in another lane and combines with the scroll's pose, so a
  pinned title can still react to the pointer (engine.md "Lanes").
- **Scroll plus plays-by-itself.** Put the scroll's pose in a `scrub` run in lane `"main"` and what plays by itself in
  clock runs in `"replace"` lanes above it; passing a point back calls `element.release(lane, { ms })` on that lane so
  the scroll's pose returns with no jump.
- **A clock run after a value run** continues at the value's speed only if its move takes the start speed (`springTo`,
  `kick`, `arc`, `throwOut`); `easeTo` sets its own speed.

## In a module

A motion module reads no browser global, so it cannot call `scrollValue`. The module makes `engine.value(0)` and
returns an input that sets it, and the page feeds that input from the scroll:

```js
scroll.onChange((n) => motion.progress(n));
```

`scroll.onChange` calls the input in the scroll event, before the frame is drawn, so the module's motion shows the scroll of
that same frame. Do not feed it with `engine.watch`: a watch runs after the frame's writes, so what it sets draws one
frame late.

## What scroll does not cover

- `scrollValue` runs on the main thread, not on the compositor (pass `{ axis: "x" }` for sideways scroll). A page that scrolls
  fast shows what is under a fixed canvas for a frame or two; `3d.md` names the fixed-canvas traps.
- Input from scroll lands at the browser's moments, so a smoothed scroll can differ by a few px between 60 and 30
  fps in `npx gerak replay`; a time-driven motion does not (engine.md "Same calls, same frames").
- A frame sequence or `<video>` time driven by scroll is a custom writer that draws the frame for the value; call
  `registerReader` from it if the checks should see it.
