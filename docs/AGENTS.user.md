# Agent instructions

This project moves its elements with gerak.

- Read `node_modules/gerak/docs/engine.md` whole before writing any motion. The moves and their params are in
  `node_modules/gerak/docs/moves.md`.
- Make every motion with gerak: one engine per page, one `engine.element` per moving node, and a `run` for each
  movement the app decides on.
- Never set `transform` or `opacity` yourself on a node the engine moves. A layout transform goes on a wrapper.
- To move an element somewhere else mid-motion, start a new run or `change` the current one; it carries on from
  where the element is.
- Draw random numbers in the app with `seeded` from `gerak/moves` and pass them in params, never `Math.random()`
  inside a move.
- Time motions against each other with `at`, computed from `clock.now()`.
- Take an element away with `remove(exit, params)`, or `remove()` with no exit; the node leaves the page when its
  exit ends.
- Check a page with `npx gerak check <folder> <page> <script.json>` (it needs `playwright-core`), with a click
  script whose clicks overlap, written as `engine.md` "Checking a page" says, and fix every jump, settle difference
  and page error it reports. `npx gerak replay` checks that the same clicks give the same motion at any frame rate.
