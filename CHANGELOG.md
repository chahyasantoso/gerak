# Changelog

What each update to gerak changed for the pages and reels that use it, newest first. gerak has no version numbers
yet, so entries are dated by the day they reached `main` (Jakarta time). The number links to the pull request with
the details. How to use anything named here: `npx gerak docs <name>`.

**Change your code** marks an update that can break or alter a page that already works.

## 24 December 2026: room for drawings on a phone

From a panel on the gorengan site that opened cut off in an app's own browser.

**New**

- `writer.drawing(node, how)` says when the browser draws a picture and holds it in memory: `"ahead"` while it is still
  invisible, so it appears with no late frame; `"near"` only close to the screen; `"none"` while something covers it;
  `"auto"` as before. A page that does not call it stays as it is.
  ([#54](https://github.com/chahyasantoso/gerak/pull/54))

## 23 December 2026: steadier motion, and pages that rest

From building the gorengan site.

**New**

- Background motion can pause and go on from exactly where it stopped: `engine.pausableTime()`. `pauseWhenHidden`
  pauses it by itself while an element is off screen or the tab is hidden.
  ([#49](https://github.com/chahyasantoso/gerak/pull/49))
- `scroll.onChange(fn)` lets scroll-driven motion draw in the same frame as the scroll, instead of one frame late.
  A page that uses `engine.watch` for this keeps the delay until it switches.
  ([#50](https://github.com/chahyasantoso/gerak/pull/50))

**Better**

- Motion steps evenly even when the page is busy, because it follows the browser's own frame times.
  ([#46](https://github.com/chahyasantoso/gerak/pull/46))
- A page where nothing moves stops asking for frames, so it uses no script time. Before, `engine.derive` and `follow`
  kept it redrawing forever. ([#45](https://github.com/chahyasantoso/gerak/pull/45),
  [#47](https://github.com/chahyasantoso/gerak/pull/47))
- Scrolling takes less work: about 0.56 ms of script per frame instead of 0.8 on the gorengan site.
  ([#45](https://github.com/chahyasantoso/gerak/pull/45))
- When `gerak check` finds an element drawn differently from what gerak wrote, it names the CSS or script animation
  that caused it. ([#48](https://github.com/chahyasantoso/gerak/pull/48))

**Fixed**

- A tiny rounding error could throw while one element read another, and lose a tap.
  ([#45](https://github.com/chahyasantoso/gerak/pull/45))
- The canvas writer no longer forces the browser to redo its layout on every draw.
  ([#45](https://github.com/chahyasantoso/gerak/pull/45))

**Change your code**

- The function given to `engine.derive` runs again only when an element it reads has moved. If it also uses something
  else, such as a variable or the window size, a change to that alone no longer updates it.
  ([#45](https://github.com/chahyasantoso/gerak/pull/45))

## 17 December 2026: a faster engine, and lessons from the Flutter port

**New**

- `element.stop({ lane })` stops every run on a lane at once, and `remove({ now: true })` takes an element out
  immediately. ([#39](https://github.com/chahyasantoso/gerak/pull/39))
- `place(node, origin, { drawn: true })` gives where a node is drawn, counting its own transform.
  ([#39](https://github.com/chahyasantoso/gerak/pull/39))

**Better**

- A long chain of elements following each other draws about 19 times faster.
  ([#40](https://github.com/chahyasantoso/gerak/pull/40))
- Springs and smooth keyframes draw about 20% faster, and a `loop` waiting for its next round about 2.4 times faster.
  ([#41](https://github.com/chahyasantoso/gerak/pull/41))
- `loop` holds the last pose when its move ends early, instead of throwing.
  ([#39](https://github.com/chahyasantoso/gerak/pull/39))

**Change your code**

- `oscillate` with a `phase` now eases into it instead of jumping there on the first frame. `fromRest: false` brings
  the jump back. ([#39](https://github.com/chahyasantoso/gerak/pull/39))
- Give `run.change()` a new params object. Editing the old object in place no longer has any effect.
  ([#41](https://github.com/chahyasantoso/gerak/pull/41))

Two more pull requests tidied the code with no change in behavior
([#42](https://github.com/chahyasantoso/gerak/pull/42), [#43](https://github.com/chahyasantoso/gerak/pull/43)).

## 14 December 2026: first fixes from the gorengan site

**New**

- `element.runs()` lists what is running on an element, for debugging.
- A scroll step in a page check can be given in the page's own unit: `{ "scroll": 1350, "of": 1660 }`.
- `gerak docs` also finds methods, such as `gerak docs cross`.

**Fixed**

- A `kick` on a scale that nothing had set yet no longer shrinks the element to 0 first.
- A second `kick` while the first still rings on an `add` lane settles back at neutral.
- `gerak check` no longer reports text meant only for screen readers, or steps too small to see.

**Change your code**

- A motion module now receives `{ engine, node }`, without `clock`. Read the time with `engine.time().current`.

All in [#36](https://github.com/chahyasantoso/gerak/pull/36).

## 6 December 2026: tools from the kite reel

**New**

- `keyframes` can move smoothly through its stops (`smooth`), and `stepped` gives a move a hand-drawn, low frame rate
  look. ([#29](https://github.com/chahyasantoso/gerak/pull/29))
- `engine.cross` calls you when a value passes a point. `set(v, { jump: true })` and `element.cut()` mark a jump as
  intended, so the checks don't report it. `scrollValue` also works sideways.
  ([#30](https://github.com/chahyasantoso/gerak/pull/30))
- `gerak render --loop` compares the poses on both sides of a looping timeline's seam, so it finds a jump there.
  ([#31](https://github.com/chahyasantoso/gerak/pull/31))
- `engine.derive` makes an element that is worked out from others, and `gerak/rig` makes 2D arms and legs with joints.
  ([#32](https://github.com/chahyasantoso/gerak/pull/32))
- `remove` can be scheduled with `{ at }`, a timeline can seek back past a removal, and writers and timelines have
  `dispose()` to clean up. ([#33](https://github.com/chahyasantoso/gerak/pull/33),
  [#35](https://github.com/chahyasantoso/gerak/pull/35))

## 4 December 2026: a stronger page check, and skills for agents

**New**

- `gerak check` follows everything gerak draws, in the DOM, Three.js and canvas. It also reports text that stays
  covered and elements drawn differently from what gerak wrote.
  ([#24](https://github.com/chahyasantoso/gerak/pull/24))
- `engine.watch`, `engine.time()`, `cubicBezier`, `renderOnce`, and custom keys for Three.js, such as shader uniforms.
  ([#25](https://github.com/chahyasantoso/gerak/pull/25))
- `npx gerak skills` installs the skills that teach an AI agent to use gerak.
  ([#26](https://github.com/chahyasantoso/gerak/pull/26))
- `kick` takes `rest`, the place to settle. ([#27](https://github.com/chahyasantoso/gerak/pull/27))

**Fixed**

- A page that stops answering ends the check with an error instead of hanging it.
  ([#25](https://github.com/chahyasantoso/gerak/pull/25))
- Three.js objects with the same name keep their keys between page loads.
  ([#27](https://github.com/chahyasantoso/gerak/pull/27))

**Change your code**

- The type `Scroll` from `gerak/dom` is now called `ScrollValue`.
  ([#25](https://github.com/chahyasantoso/gerak/pull/25))
- The Three.js writer leaves an object's `visible` to the page, except when its opacity reaches or leaves 0.
  ([#25](https://github.com/chahyasantoso/gerak/pull/25))
- The report from `gerak check` has a new shape. ([#24](https://github.com/chahyasantoso/gerak/pull/24))

## 2 December 2026: checking motion without a browser

**New**

- `gerak check motion.js script.json` checks a motion module from its numbers alone, without opening a browser.
  ([#22](https://github.com/chahyasantoso/gerak/pull/22))
- `gerak check` follows Three.js objects, and can take measurements and screenshots at chosen moments.
  ([#15](https://github.com/chahyasantoso/gerak/pull/15))
- `gerak docs <name>` prints how to use one thing. ([#17](https://github.com/chahyasantoso/gerak/pull/17))
- DOM elements can turn in 3D with `rotateX`, `rotateY`, `depth` and `perspective`.
  ([#11](https://github.com/chahyasantoso/gerak/pull/11))
- `engine.smooth` gives a value that springs after another, and `createCanvasWriter` draws many particles.
  ([#8](https://github.com/chahyasantoso/gerak/pull/8))

**Fixed**

- Fading out an element whose opacity was never set no longer makes it vanish at once.
  ([#12](https://github.com/chahyasantoso/gerak/pull/12))
- `gerak check` no longer reports false jumps on fast or scroll-driven motion.
  ([#21](https://github.com/chahyasantoso/gerak/pull/21))

## 1 December 2026: the first gerak

- The engine, its first moves, the DOM writer, and the tools `gerak check`, `gerak replay` and `gerak render`.
  ([#1](https://github.com/chahyasantoso/gerak/pull/1))
- Stacking order (`z`), custom keys, and `composeWriters` to use several writers together.
  ([#2](https://github.com/chahyasantoso/gerak/pull/2))
- The moves `oscillate`, `loop`, `scrub`, `keyframes` and `along` (follow a path).
  ([#3](https://github.com/chahyasantoso/gerak/pull/3))
- Scroll-driven motion with `scrollValue`, waiting for assets with `ready`, and an engine that keeps running when one
  move throws. ([#4](https://github.com/chahyasantoso/gerak/pull/4))
- Timelines that play, loop and seek, text split into letters or words, staggered starts, and a single file for pages
  without a bundler. ([#5](https://github.com/chahyasantoso/gerak/pull/5))
- `relayout` keeps elements smooth when the page's layout changes, and a dragged element keeps its speed when let go.
  ([#6](https://github.com/chahyasantoso/gerak/pull/6))
- Three.js objects and DOM elements move on one engine, with `gerak/three`.
  ([#7](https://github.com/chahyasantoso/gerak/pull/7))
