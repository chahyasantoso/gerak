---
name: gerak-check
description: Which gerak check to run and how to read its report. Use it whenever motion built with gerak needs checking or a check has reported something - writing a script for `npx gerak check`, `replay` or `render`, a report that is not clean, jumps, settledOff, frameRate, "drawn differs", "held over text", a stalled page, nothing followed, a reel's frames - and before calling any motion work done.
---

# Checking gerak motion

Each check plays the motion on virtual time and reads what the engine wrote, so its answer does not depend on how
fast the machine is. Each one is enough on its own: write no other browser test, probe script or screenshot loop.
Every rule here is stated in full in `node_modules/gerak/docs/engine.md`; this page says which check to run when and
what to do with its report.

## Which check, when

| Moment | Run | Read in engine.md |
| --- | --- | --- |
| After every change to the motion module | `npx gerak check motion.js script.json` (no browser, about a second) | Checking the motion |
| Once the module is clean, to see the page's looks and wiring | `npx gerak check . index.html script.json --sheet sheet.png`, with `frame` steps | Checking a page |
| A page that must work at phone width too | the same with `--sizes 1280x800,390x844` | Checking a page |
| A page for the public, once it is wired | the same with `--reduced`: the page as a visitor sees it who asked for less motion | Reduced motion |
| A reel or video | `npx gerak render . index.html --ms <n> --verify --sheet sheet.png` | Checking a page (A reel) |
| A page that feels slow on a computer | `--real --diagnostics` on the page check, for frame cost per span of the scroll and startup boot metrics (long tasks, initial transfer, LCP, non-composited animations), and the long tasks and loads the script's first input sets off | Checking a page |
| A page that feels slow on a phone | no check can say: `createFrameRecorder`, on the phone itself | On a phone |

`replay` compares 60 and 30 fps on the page. The motion check already compares them on the module, so run `replay`
only for a page whose motion is not in a module.

## Writing the script

Two whole pages with both their scripts, to copy: [start.md](../gerak/references/start.md) (clicks and a hover) and
[touch.md](../gerak/references/touch.md) (a throw and a swipe).

- **The module script** calls the module's inputs: `call` once, `sweep` for a scroll or a drag, `probe` to record
  poses and each element's `element.runs()`. Make it play what a visitor does, in bursts, with the gaps a visitor leaves: the check compares a pass that
  waits for rest before each step with one that overlaps them, which is how a motion that ends somewhere different
  when hurried is found.
- **A drag or a throw is one `gesture`:** `{ "gesture": [{ "call": "grab" }, { "sweep": "move", "from": 0, "to": 90, "ms": 160 },
  { "call": "drop" }] }`. As steps of their own the slow pass would rest before the drop, and the throw would have no speed.
- **Reduced motion:** `"reduced": true` in the module script (`--reduced` on the page check) plays it once more as a
  visitor who asked for less motion, and names what still moves by itself.
- **Start a sweep where the last one ended.** One that starts elsewhere throws the page there; `notes` says so and the jumps
  just after it are not counted, so nothing is checked there.
- **A timed reel's module script** is one `call` step and one settle past the film's length, with no `probe` steps:
  `probe` steps make the slow pass wait for rest before each step, so later steps land at other scene times and
  `settledOff` reports elements that are fine.
- **The page script** follows nodes: `track` with `name` for DOM elements, `follow` for named nodes of any writer
  (an `Object3D`'s `name`, a DOM `id`, a particle's `name`). A scrolled page is checked by scrolling down and back
  (or sideways with `"axis": "x"` on a scroll step); a scroll step is a share from 0 to 1, or
  `{ "scroll": 1350, "of": 1660 }` in the page's own unit. Add one `frame` step at each state worth seeing, so the sheet
  shows them.
- **What fingers and keys do is checked with fingers and keys:** `{ "drag": "#card", "by": [200, 0], "pointer": "touch" }`, with
  `"hold": 300` for what a finger picks up by resting on it, and `{ "key": "ArrowRight" }` for the way without a pointer.
- **A page with a loading screen** calls `ready(promise)` with what it waits for; the tools play the screen to its end and start
  the script after it. Without it the first steps land on the loading screen.

## Reading the report

Read in this order, and stop as soon as one says the check did not run as meant.

1. **`errors`.** A page error, an input that throws, a selector or name that matches nothing, or a stalled page. A
   stall means the page waited in a loop (usually on `performance.now()`) at the step it names.
2. **`followed`** (page check). 0 elements and 0 nodes means nothing was checked, however clean the rest looks.
   `moved` 0 means the page never called the motion: fix the wiring, not the motion.
3. **`jumps`.** A node moved too far in one frame. The finding names the node, the time and the scroll; open that
   moment in the motion, usually a run that starts from a place the node is not at.
4. **`settledOff`.** Hurried input ends somewhere else than patient input. The final pose must follow from the
   inputs alone, never from the order or timing of the calls.
5. **`frameRate`** (module check). A pose differs between 60 and 30 fps: `Math.random()`, `performance.now()` or
   frame counting inside a move.
6. **`reduced`** (module check). It still moves with reduced motion on: a move that reads another element and also moves by
   itself (let it ask `world.reduced`), or a page that moves it by hand. If it must move, run it with `reduced: "play"`.
7. **`findings`** (page check). "Drawn differs" means two owners write one property: let the engine write it and stop
   the CSS or page code. It names the CSS transition or animation that sets it, when one does. "Held over text" means a moving node covers text; move the path or the text, or mark an
   intended overlap with `data-gerak-allow-overlap`.

Each failure's exact rule and fix is in engine.md: under "Checking the motion" for the module report, and under
"Each failure and its fix" for the page report. For motion that starts late or not at all, a `probe` at that moment
shows each element's runs and their state; engine.md "Debugging" lists the other ways to look.

## When to stop

- **`clean` is not a reason to ship: look at the sheet.** The rules find broken motion, not wrong motion. Open
  `sheet.png` and compare it with what was asked for.
- **`info`, `stillMoving`, `notes` and `diagnostics` never decide `clean`.** Read them when the sheet looks wrong; do not
  chase them otherwise.
- **Once the module check is clean and the sheet looks right, the motion is done.** Each further run costs time and
  finds nothing new; run again only after a change.
