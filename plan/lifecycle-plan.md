# Lifecycle: a node that leaves at a time, and a writer that ends

## Goal

An agent leaving a scene, or ending an element's life at a set time, writes `el.remove(exit, params, { at })`, the
way every other call takes `at`. A page that builds its engine again (a route change, hot reload) calls `dispose()`
and is left with nothing behind. Today:

- `remove` is the one call with no `at`. Inside a timeline it fires at scene time 0, a trap that only a sentence in
  `engine.md` warns of.
- Writers register a reader on `globalThis` and nothing removes it.

Backlog entries: D4 (`remove` at a scene time) and D36 (a writer's reader stays registered), in `deferred-plan.md`.
The owner decided on 2026-12-06 to build them together, after `kite-plan.md`.

## Why the two go together

- **The engine side of D4 is easy.** The exit run is scheduled at `at`, as `run` already does.
- **The hard part is the writer.** Taking a node out loses where it was:
  - the DOM writer's `detach` calls `node.remove()`;
  - the Three.js writer calls `removeFromParent()`.

  A timeline seeked back to before the removal rebuilds its scene and writes the node again, and nothing puts it
  back. So the writer must keep the node's place while the node may come back.
- **A place that is kept must be freed at some point.** A timeline can seek back at any moment, so the only time a
  place is surely not needed is when the page is done with the writer. That is the `dispose` D36 lacked a reason
  for. The same call takes the writer's reader off `globalThis`.

## Decisions

- **`remove` takes `at`.** The forms are `remove({ at })` and `remove(exit, params, { at })`. `at` means what it
  means for `run`. Without `at`, `remove` behaves as it does today.
- **The writer owns how a place is kept.**
  - The call is `detach(node, { keep: true })`. The writer takes the node out and leaves a placeholder in its place:
    - **DOM:** an empty comment node, put where the node was with `replaceWith`.
    - **Three.js:** an empty `Object3D` at the same index in the same parent.
    - **Canvas:** the node's draw-order number.
  - A later `write` of a node whose place is kept puts the node back exactly where the placeholder is, so siblings
    removed and restored in any order keep their order.
  - `detach(node)` without `keep` behaves as it does today.
- **Who asks for `keep`, and who frees it.**
  - The timeline asks for `keep`, because a seek can bring the node back.
  - A live engine never asks, because a removed node never comes back.
  - `timeline.dispose()` stops playback and detaches each kept node for good, removing its placeholder.
- **`Writer.dispose?()`.** It is optional, like `flush`.
  - It drops every kept place and placeholder, removes the writer's reader from `globalThis`, and forgets every
    record.
  - A write after `dispose` throws.
  - `composeWriters` and `routeWriters` forward `keep` and `dispose` to each writer once.
  - `registerReader` returns the function that removes the reader. The writer's `dispose` calls it.
- **The checks.**
  - A node removed at a time is gone from that time on. It is not "nothing moved", and its leaving is not a jump.
  - In `check`, `replay` and `render`, a timeline seeked back past a removal shows the node as it was.
- **Docs.**
  - `engine.md` (Elements and runs, Timeline) says `remove` takes `at`, and drops the "leave a scene by running to
    `opacity: 0`" advice.
  - Each writer's entry says what `dispose` frees.
  - The `gerak` skill's reel reference uses `remove` with `at` to leave a scene.
- **Order.**
  - **L1:** the writer's places and `dispose` (D36, and D4's writer half).
  - **L2:** `remove` at a time, in the engine and the timeline (D4).
  - One pull request each.
- D13, a removed element's entry waiting in the start-time queue, stays *Measure first*. L2 adds a test that an
  element removed at a time before its scheduled start leaves no entry behind.

## Invariants

| # | Invariant | Owner | Test |
| --- | --- | --- | --- |
| E83 | `detach(node, { keep: true })` and a later `write` put the node back in its place: the same parent and sibling order in the DOM, the same parent and index in Three.js, the same draw order on a canvas. This holds when siblings are kept and restored in any order. `detach` without `keep` is unchanged. | `dom` (writer, canvas), `three` (writer) | `writer.test.ts`, `canvas-browser.test.ts`, `three-browser.test.ts` |
| E84 | After `dispose()`: the writer's reader is gone from `globalThis`, no placeholder is left, and a write throws. `composeWriters` and `routeWriters` forward `keep` and `dispose` once to each writer. | `dom`, `three`, `core` (reader) | `writer.test.ts`, `reader-browser.test.ts` |
| E85 | `remove(..., { at })` gives the same poses and the same detach time as the same `remove` called at `at`, live and in a timeline. Removed before its start, an element leaves no start-queue entry. | `core` (engine) | `remove-at.test.ts` |
| E86 | A timeline seeked back past a removal shows the node in its place with the same frame as before the removal. Seeking forward again, `replay` and `render --verify` agree. `timeline.dispose()` leaves no kept node or placeholder. `check` reports neither "nothing moved" nor a jump for a timed removal. | `core` (timeline), `tools` | `timeline.test.ts`, `render-browser.test.ts`, `check-browser.test.ts` |

## Status

- [x] L1: kept places and `dispose` on every writer, `registerReader` returning its removal (D36); E83, E84.
- [ ] L2: `remove` at a time, timeline seek-back and `timeline.dispose()`, checks and docs (D4); E85, E86.
