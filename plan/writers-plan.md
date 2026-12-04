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
`createDomWriter` does. A custom key is written by its function only and never read as a transform; a custom key
named like a built-in one (`opacity`, `x`) replaces it, as in `createDomWriter`, so materials and `visible` stay
untouched. When a pose stops carrying a key, the function is called with the value of the object's first write
carrying it (a uniform has no unset, so never `undefined`); `engine.md` says to put a uniform's resting value in the
element's rest, so it is never dropped. Non-finite values are skipped. A uniform's home
(`material.uniforms.uHorizon.value`, an object field) is the function's choice.

### A side effect on a value, and a time value (D23)

- `engine.watch(signal, fn)` calls `fn(value)` once per tick in which the signal's value changed, after the poses
  are written and before the writers flush, so a uniform it sets is in the same render; a tick in which a watch
  fires flushes the writers. The first tick after `watch` calls `fn` with the current value. A watched signal that
  moves keeps the engine ticking: a smoothed value until it lands, `time()` always. It returns a function that stops
  it. `fn` writes no pose: reading a value to draw a canvas frame or set a uniform is its whole job. A `fn` that
  throws is stopped and its error rethrown after the tick.
- `engine.time()` returns a signal of the engine clock's time in ms, so a uniform that runs with time (`uTime`)
  follows the same clock `replay` and `render` control; a manual clock moves it too. It cannot be a run's `time` or a
  lane's `weight`; passing it throws. Pause and resume that keep elapsed time are not covered (deferred D38).

### A `cubic-bezier` ease (D24)

`cubicBezier(x1, y1, x2, y2)` in `gerak/moves` returns an easing function wherever the named curves are accepted,
equal to CSS `cubic-bezier()` within 1e-4.

### `visible` stays the page's (D25)

`createThreeWriter` writes `visible` only when an object crosses opacity 0: it sets `visible = false` when `u`
becomes 0, and once `u > 0` again it puts back the value it found, only if `visible` is still the `false` it set.
Writes that stay at 0 or stay above it, and poses with no `opacity`, never write `visible`, so a page can show or
hide an object the engine moves. A page that hides an object while the writer has it hidden is not told apart from
the writer's own hide; `engine.md` (3D, Rest) states the rule and that limit.

### An exported `ScrollValue` type (D26)

`gerak/dom` exports `type ScrollValue`, the handle `scrollValue` returns. The handle's type was exported as `Scroll`,
a name nobody found; it is renamed, not aliased, so the handle has one name.

### One render per tick for writers sharing a renderer (D27)

`renderOnce(render)` in `gerak/three` returns a writer that writes nothing, plus `mark()`: its `flush` renders once
per tick that marked. Writers sharing a renderer take `render: frame.mark`, a `watch` that sets a uniform calls
`frame.mark()`, and the page puts it last: `composeWriters(routeWriters(is, a, b), frame)`.

### A page that stops answering (D37)

- The page tools freeze `performance.now()` between the frames they draw, so a page that busy-waits on it never
  returns. Every call a session makes into the page (a step, a frame batch, a read, a capture) has a deadline,
  `stall` in the script (ms, default 10000).
- The session takes the tab's target id when it opens the tab, while the page still answers. Past the deadline it
  closes the tab through the browser (`Target.closeTarget`), which ends its renderer even while its script spins
  (measured: the renderer is gone within milliseconds); no process is killed by id, since a pid cannot be tied to one
  tab while sessions open tabs side by side. The report carries an error naming the pass, the burst, the step and the time:
  `check` is not clean, `replay` not the same, `render` fails. The browser still closes as every session ends.
- A load is told apart from a stall by a heartbeat, not a deadline: while the page loads, the session sends it a
  trivial `Runtime.evaluate` every 250 ms, which runs on the page's main thread. A load ends as a stall when no
  heartbeat is answered for `stall` ms; a page waiting on the network keeps answering and loads up to 30 s.
- `engine.md` (Checking a page) states that the tools freeze `performance.now()` between frames and that a page must
  never wait on it in a loop.

## Invariants

| # | Invariant | Owner | Test |
| --- | --- | --- | --- |
| E63 | A custom key on `createThreeWriter` is written only by its function, with the pose's value, cleared to its first-written value when dropped, and replayed the same at 60 and 30 fps; a custom key named like a built-in one replaces it, so materials and `visible` stay untouched. | `three` | `test/three/writer-custom.test.ts` |
| E64 | `engine.watch` calls `fn` once per tick in which the value changed, never on an idle tick, after the writes and before the flush, with the same values at the ticks 60 and 30 fps share; a moving watched signal keeps the engine ticking; the returned stop ends it; a throwing `fn` is stopped. `engine.time()` follows the clock, a manual clock moves it, and it cannot be a run's `time` or a lane's `weight`. | `core` | `test/core/watch.test.ts` |
| E65 | `cubicBezier` matches CSS `cubic-bezier()` within 1e-4 over a grid of control points, including overshoot `y`. | `moves` | `ease.test.ts` |
| E66 | A Three.js object the page sets visible after the first write stays visible under poses without `opacity` and under writes that stay above 0; at opacity 0 it hides, and back above 0 it returns to the value it had, unless the page showed it meanwhile. | `three` | `test/three/writer.test.ts` |
| E67 | `ScrollValue` is exported and equals `ReturnType<typeof scrollValue>`; `Scroll` is no longer exported. | `dom` | `test/dom/types.test.ts` (type test) |
| E68 | Two writers routed to one renderer through `renderOnce` render once per tick that wrote or whose watch marked, and never on an idle tick. | `three` | `test/three/render-once.test.ts` |
| E71 | A fixture page that busy-waits on `performance.now()` at one step ends its session within `stall` plus 5 s, and `check`, `replay` and `render` each end with an error naming the step; its tab and renderer are gone; a page that spins while loading ends within `stall` plus 5 s, and one whose load waits on the network longer than `stall` loads; a page that answers is unaffected and a check after it runs clean. | `tools` | `stall-browser.test.ts` |

## Docs

`engine.md`: the 3D section names `custom`, `renderOnce` and the `visible` rule; Values names `watch` and `time`;
the moves reference gains `cubicBezier` (`npm run reference`). Each export gets its `gerak docs` entry (E48).
Checking a page names `stall`, the frozen `performance.now()` and the error a stalled page gives.

## Status

- [x] E63 custom keys.
- [x] E64 `watch` and `time`.
- [x] E65 `cubicBezier`.
- [x] E66 `visible`.
- [x] E67 `ScrollValue`.
- [x] E68 `renderOnce`.
- [x] E71 a page that stops answering.
