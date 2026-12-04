# Agent instructions

This project moves its elements with gerak.

- Read `node_modules/gerak/docs/engine.md` once, whole, before writing any motion; `npx gerak docs <name>` prints one
  entry of it again. It is the only document; there is nothing else in the package to read or search.
- Make every motion with gerak: one engine per page, one `engine.element` per moving node, and a run for each
  movement the app decides on. Never set `transform` or `opacity` yourself on a node the engine moves.
- Put the motion in one module the page imports and wires its events to (Checking the motion in `engine.md`). Check
  it with `npx gerak check motion.js script.json` after each change and fix what it reports; it runs in about a
  second, with no browser.
- Look at the page once it moves right: `npx gerak check . index.html script.json --sheet sheet.png` with `frame`
  steps, or `npx gerak render ... --verify --sheet sheet.png` for a reel. Write no other browser test or verification
  script, and inspect only `sheet.png` visually unless it shows a defect.
- `followed` 0 in the page check's report means nothing was checked. `"clean": true` is not a reason to ship: look at
  the sheet.
