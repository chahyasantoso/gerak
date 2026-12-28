---
name: gerak
description: How to make anything move with gerak, the motion engine this project uses. Read it before writing any motion code here - a transition, a spring, a hover or click reaction, something to drag, throw or swipe, scroll-driven or pinned sections, a Three.js or WebGL scene, shader uniforms driven by scroll or time, particles on a canvas, split text, a layout change that animates, reduced motion, a page that stutters on a phone, or a video reel - even when the request never says "gerak" or "animation". It gives the workflow, the rules that keep motion continuous and checkable, and which reference to read for the task.
---

# Making things move with gerak

gerak moves the elements of a page or a reel. The app decides when things move; gerak keeps each motion continuous
when it starts, changes or stops, combines motions on one element, and draws the same frames for the same calls.
Most of what a motion page needs already exists as an export. A helper you write yourself is code nobody checked;
the export is tested and is what the checks understand.

## Workflow

1. **Read the reference for the task** (table below; [references/start.md](references/start.md) is a whole small page to
   copy when the project has no motion yet), then look up each export it names with
   `npx gerak docs <name>`. `npx gerak docs` with no name lists every name; a section goes by its
   heading, as `npx gerak docs "On a phone"`.
2. **Put the motion in one module** that takes `{ engine, node }` and returns its inputs (the `Motion` type); it
   reads the time with `engine.time().current`.
   The page imports it and calls the inputs from its events with plain numbers. Keeping the motion apart from the
   page is what lets it be checked on numbers in about a second, with no browser.
3. **Check the module after each change:** `npx gerak check motion.js script.json`, and fix what it reports. The
   `gerak-check` skill says how to write the script and read the report.
4. **Wire the page:** one engine, its writer for what the page draws (DOM, Three.js, canvas, or several routed),
   and the page's events calling the module's inputs.
5. **Look once it moves right:** one page check with `frame` steps and `--sheet sheet.png` (a reel:
   `npx gerak render ... --verify --sheet sheet.png`), then open the sheet. Write no other browser test or
   verification script: the checks already play the page on virtual time and read every followed node.

## Rules, and why

- **One engine per page, one element per moving node, one run per movement the app decides on.** The engine hands
  motion over between runs on the same element, so a new run starts from where the old one is and as fast as it is
  going. Two engines, or two elements on one node, fight over it and the hand-over is lost.
- **Never set `transform` or `opacity` yourself on a node the engine moves.** Its writer owns them and writes them
  every frame, so your write is undone or flickers. Drive every other property as a pose key too, so `keyframes`,
  `scrub` and smoothing reach it and the checks see it: on the DOM writer an unknown key is already a CSS variable
  (a pose `{ sink: 0.4 }` writes `--sink`); a property that needs code (`clip-path`, a shader uniform, a material value) gets a
  `custom` key on its writer.
- **A move is a pure function of its own time.** No `Math.random()`, `performance.now()` or frame counting inside
  one: the same calls must draw the same frames at 60 and 30 fps, and `check` reports a move that does not. Use
  `seeded` for scatter and the run's own time for anything that runs with time.
- **A side effect that is not a pose** (drawing a canvas frame, setting a uniform no element carries) goes in
  `engine.watch`, never in an invisible element whose draw runs it. `engine.time()` is the clock as a value.
- **Input is a value.** Scroll, a pointer or a slider is `engine.value` set from the event (`scrollValue` does it for
  scroll). Smooth one source once with `engine.smooth` and share the signal; every run reading it then agrees.
- **An `engine.derive` function reads only the poses it is given.** It runs again only when one of them changed, so a
  window size or variable read inside it goes stale with no error. Bring that number in as an input element:
  `npx gerak docs derive` shows how.
- **Wait on nothing in a loop.** The tools freeze `performance.now()` between frames, so a busy-wait never returns
  and the check ends the page as stalled.
- **Honour reduced motion with one line,** `obeyReducedMotion(engine)`, before the first run. Write no second version of
  the motion for it; `"reduced": true` in the check's script proves it.
- **What is laid out together is worked out together:** `engine.deriveAll` for the letters of a word or a fan of cards,
  not a derive for each. What comes and goes (picked pieces) is a member of an `engine.group()`.
- **Look before you write.** Reaching for a bezier solver, a render dirty flag, a lerp table, a scroll listener or
  a projection from screen px to 3D means the export probably exists: `npx gerak docs` and the reference table
  first.

## What to read

| The task has | Read |
| --- | --- |
| A first moving thing in a project, or how module, page and checks fit together | [references/start.md](references/start.md) |
| Scroll-driven motion: progress, pinned or passing sections, parallax, scroll-linked `clip-path` | [references/scroll.md](references/scroll.md) |
| A Three.js or WebGL scene: objects, cameras, shaders and uniforms, a canvas fixed under the page, a picture that stands in until 3D loads, soft shadows, boot budget, late writers via `createWriterRouter` | [references/3d.md](references/3d.md) |
| Many small things drawn on one canvas: particles, bursts, confetti, a field | [references/particles.md](references/particles.md) |
| A hover, press or click reaction on top of other motion | a lane per kind of motion, so a reaction adds to what runs below it; engine.md "Lanes" and `npx gerak docs release`, then `springTo` or `easeTo` |
| Ambient motion that should stop while nobody sees it and go on from there | `engine.pausableTime()` passed to the run, with `pauseWhenHidden`; `npx gerak docs pauseWhenHidden` |
| A page that must be smooth on a phone: first frame, late frames, large pictures, a panel that opens cut off, the address bar | [references/phone.md](references/phone.md) |
| Something a finger or mouse drags, throws, swipes or snaps: a card, a carousel, a sheet, a dial | [references/touch.md](references/touch.md) |
| A layout change that animates: cards that reorder, filter or resize | `relayout` (and `place` to read where a node sits); engine.md "Layout" |
| Motion that must follow a layout that changes with the window | the page's containers carry the layout, the engine moves what is inside; engine.md "Layout", A layout that changes with the window |
| Letters or words that enter one by one | `splitText`, then `stagger` over the pieces; engine.md "Text" |
| A reel or video, or a scene to play, loop, pause and seek | [references/timeline-reel.md](references/timeline-reel.md) |
| Things worked out from others: a string between two hands, letters that make way, a pile that grows | [references/derived.md](references/derived.md) |
| Reduced motion: a move of your own, a spinner that must turn, a switch on the page | [references/reduced-motion.md](references/reduced-motion.md) |
| A part of the page that goes away for good (a single-page app) | `engine.dispose()`, then `writer.dispose()`; `npx gerak docs engine.dispose` |
| A 2D joint chain or character's arm whose hand is a node | `rig` from `gerak/rig`; engine.md "Rigs" and `npx gerak docs rig` |
| Checking motion or reading a check report | the `gerak-check` skill |
| One export, by name | `npx gerak docs <name>` |

For what the references do not cover, read the matching section of `node_modules/gerak/docs/engine.md`, the one
complete reference: Pose, Elements and runs, Lanes (motions that combine), Moves, Values, Layout (a DOM change
that animates), Text (letters and words), Same calls, same frames, Debugging. One section: `npx gerak docs "Lanes"`.
