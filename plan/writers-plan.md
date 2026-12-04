# Writers: shader values, side effects and shared renderers driven by the engine

## Goal

An agent building a WebGL scroll page drives shader uniforms, material values and canvas draws from the engine the
way it drives a position, so `keyframes`, `scrub` and `engine.smooth` reach them and `check` sees them, instead of
writing its own writers and invisible-particle tricks.

The reef site wrote four writers of its own (water, nautilus, sea rise, the return section's `flatness`; about 160
lines), an invisible `ParticleNode` whose `draw` runs a side effect in at least four places, a bezier solver
(54 lines), a dirty flag so two writers render one renderer once (10 lines), and a workaround for
`createThreeWriter` undoing the page's `visible` (the octopus was missing for a whole round). Backlog entries:
`deferred-plan.md` D22–D27.

It also carries one tools fix (D37): a page that stops answering ends a `check`, `replay` or `render` with an error
instead of hanging it, so an agent gets a report and no Chromium renderer is left spinning.

## Decisions

### Custom keys on the Three.js writer (D22)

`createThreeWriter({ render, view?, custom? })` takes `custom: { [key]: (object, value) => void }`, as
`createDomWriter` does. A custom key is written by its function only, cleared (called with its rest value, the value
at the object's first write carrying it, or skipped when the key has none) when a pose stops carrying it, and never
read as a transform. A uniform's home (`material.uniforms.uHorizon.value`, an object field) is the function's choice.

### A side effect on a value, and a time value (D23)

- `engine.watch(signal, fn)` calls `fn(value)` once per tick in which the signal's value changed, after the writers
  flush; it returns a function that stops it. `fn` writes no pose: reading a value to draw a canvas frame or set a
  uniform is its whole job.
- `engine.time()` returns a signal of the engine clock's time in ms, so a uniform that runs with time (`uTime`)
  follows the same clock `replay` and `render` control; a manual clock moves it too.

### A `cubic-bezier` ease (D24)

`cubicBezier(x1, y1, x2, y2)` in `gerak/moves` returns an easing function wherever the named curves are accepted,
equal to CSS `cubic-bezier()` within 1e-4.

### `visible` stays the page's (D25)

`createThreeWriter` writes `visible` only to hide an object at opacity 0: it sets `visible = false` when `u === 0`
and puts back the value it found when it hid it once `u > 0`. A pose with no `opacity` never writes `visible`, so a
page can show or hide an object the engine moves. `engine.md` (3D, Rest) says so.

### An exported `ScrollValue` type (D26)

`gerak/dom` exports `type ScrollValue`, the handle `scrollValue` returns.

### One render per tick for writers sharing a renderer (D27)

`renderOnce(render)` in `gerak/three` returns `{ mark, flush }`: writers sharing a renderer call `mark()` when they
write, and the shared `flush` renders once per tick that marked. `createThreeWriter({ render })` accepts the `mark`
as its `render`; `routeWriters` flushes it once.

### A page that stops answering (D37)

- The page tools freeze `performance.now()` between the frames they draw, so a page that busy-waits on it never
  returns. Every call a session makes into the page (a step, a frame batch, a read, a capture) has a deadline,
  `stall` in the script (ms, default 10000).
- Past the deadline the session closes the tab through the browser (`Target.closeTarget`), which ends its renderer
  even while its script spins, and the report carries an error naming the pass, the burst, the step and the time:
  `check` is not clean, `replay` not the same, `render` fails. The browser still closes as every session ends.
- `engine.md` (Checking a page) states that the tools freeze `performance.now()` between frames and that a page must
  never wait on it in a loop.

## Invariants

| # | Invariant | Owner | Test |
| --- | --- | --- | --- |
| E63 | A custom key on `createThreeWriter` is written only by its function, with the pose's value, cleared when dropped, and replayed the same at 60 and 30 fps; two writers cannot claim one key. | `three` | `test/three/writer-custom.test.ts` |
| E64 | `engine.watch` calls `fn` once per tick in which the value changed, never on an idle tick, after flush, with the same calls at 60 and 30 fps; the returned stop ends it. `engine.time()` follows the clock and a manual clock moves it. | `core` | `watch.test.ts` |
| E65 | `cubicBezier` matches CSS `cubic-bezier()` within 1e-4 over a grid of control points, including overshoot `y`. | `moves` | `ease.test.ts` |
| E66 | A Three.js object the page sets visible after the first write stays visible under poses without `opacity`; at opacity 0 it hides, and back above 0 it returns to the page's value. | `three` | `test/three/writer.test.ts` |
| E67 | `ScrollValue` is exported and equals `ReturnType<typeof scrollValue>`. | `dom` | `types.test.ts` (type test) |
| E68 | Two writers routed to one renderer through `renderOnce` render once per tick that wrote and never on an idle tick. | `three` | `test/three/render-once.test.ts` |
| E71 | A fixture page that busy-waits on `performance.now()` at one step ends `check`, `replay` and `render` within `stall` plus 5 s, each with an error naming the step; its tab is closed; a page that answers is unaffected and a check after it runs clean. | `tools` | `stall-browser.test.ts` |

## Docs

`engine.md`: the 3D section names `custom`, `renderOnce` and the `visible` rule; Values names `watch` and `time`;
the moves reference gains `cubicBezier` (`npm run reference`). Each export gets its `gerak docs` entry (E48).
Checking a page names `stall`, the frozen `performance.now()` and the error a stalled page gives.

## Status

- [ ] E63 custom keys.
- [ ] E64 `watch` and `time`.
- [ ] E65 `cubicBezier`.
- [ ] E66 `visible`.
- [ ] E67 `ScrollValue`.
- [ ] E68 `renderOnce`.
- [ ] E71 a page that stops answering.
