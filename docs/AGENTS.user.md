# Agent instructions

This project moves its elements with gerak.

- Read `node_modules/gerak/docs/engine.md` once, whole, before writing any motion (`npx gerak docs <name>` prints one entry of it again). It is the only document; there is
  nothing else in the package to read or search.
- Make every motion with gerak: one engine per page, one `engine.element` per moving node, and a run for each
  movement the app decides on. Never set `transform` or `opacity` yourself on a node the engine moves.
- Check the page with the one command `engine.md` names for it (`npx gerak check` for a page with clicks or scrolling,
  with `--sheet sheet.png` when the script has `frame` steps, or `npx gerak render ... --verify --sheet sheet.png` for
  a reel) and fix what it reports. It runs in Chromium; write no other browser test or verification script, and inspect
  only `sheet.png` visually unless it shows a defect.
