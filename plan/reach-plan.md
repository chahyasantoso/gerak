# Reach: hands, reduced motion, phones and big pages

## Goal

Someone building a page with `gerak` picks things up with a finger and throws them, honours a visitor who asked for
less motion with one line, sees on a real phone where frames come late, and puts a whole word or crowd in motion
without the page slowing down. Until now each of these was built by hand on every site.

The round comes from the gorengan site's notes (`docs/gerak-feedback.md`, items 9 to 15, 22, 25 and 31), the
comparison with the Flutter port (`gerak-ideas-from-flutter.md`, ideas 2 to 5, 8 and 9) and the backlog item D12. The
owner asked on 2026-12-24 to take `gerak` as far as it goes, on a new branch, without asking step by step.

## Decisions

- **One branch, one commit for each batch.** The owner decides when it goes into `main`.
- **Every batch** passes `npm run check`, and `npm run check:browser` when it touches what a browser test covers.
- **A page that uses none of this moves as before.** What changes a working page is listed in `CHANGELOG.md`.
- **API shapes below are the decisions.** If a test shows that a shape cannot keep an invariant, the shape changes in
  this plan first.

### R1: hands

Dragging has two halves. The page knows pointers, and the motion knows numbers, so a motion module can be checked
without a browser.

- **`drag(node, target, options?)`** in `gerak/dom` turns pointer events into `target.grab(at)`, `target.move(dx, dy, at)`
  and `target.drop(at)`, with `dx` and `dy` in px since the grab. A mouse picks up after 3 px, so a click stays a click. A
  finger picks up by resting for `hold` ms, or at once along `axis`; any other swipe scrolls the page. The first move
  decides, before the browser starts to scroll.
- **`createHand(engine, element, options?)`** in `gerak/moves` is a target that holds an element. Its lane sits on top of the
  element's other motion, so what is held may keep moving underneath: `grab()` takes it from where it shows,
  `drop()` gives it back to that motion, and `drop(move, params)` ends in a move that starts at the speed it was thrown.
- **Moves for letting go:** `glide` slows from the speed it had and springs back from `min` and `max`; `snapTo` lands on the
  stop nearest to where a glide would end; `carry` adds the value it runs on to where a property was.
  `landing` is that end as a number, for a page that must know the stop.
- **`rubberBand` and `unband`** stretch a number past an edge and undo it, so a finger can catch a stretch midway.
- **`springFeel(ms, bounce?)`** gives `stiffness` and `damping` from how long a spring takes to look at and how much it bounces.
- **A throw keeps its speed when frames come late.** `drag` tells the target where the pointer is once more at the drop only
  when it had rested for 40 ms, or that last word halves the speed of a throw drawn at 20 fps.
- **`wrap`** on `springTo` and `easeTo` names keys that come round (`{ rotate: 360 }`), so they take the short way.
- **`element.pose()`** is the pose the element shows at the clock's now.
- **`release`** takes an `ease`, so a lane can fade out other than evenly. It may overshoot.

### R2: one switch for reduced motion

- **One owner: the engine.** `engine.reduceMotion(on)`. A page does not pass a flag to each part, and no move decides for
  itself unless it wants to.
- **What it does to a run on the clock,** for every key but `opacity`: a run that ends shows its end at once, a run that never
  ends holds where it was, an exit holds where it is, and a `release` is done at once. `opacity` plays as before, so
  things still fade in and out.
- **What it leaves alone:** runs on a value (the visitor moves them), and moves that read other elements, whose leaders
  are still already. `world.reduced` tells such a move; `follow` catches at once.
- **`engine.smooth`** lands at once.
- **`run(move, params, { reduced: "play" })`** keeps one run playing, for motion that carries meaning.
- **`obeyReducedMotion(engine)`** in `gerak/dom` follows the visitor's setting while the page is open.
- **The checks:** `"reduced": true` in a motion script plays one more pass and reports what still travels with no input;
  `gerak check ... --reduced` opens the page as such a visitor.

### R3: phones

- **`createFrameRecorder(clock, { part? })`** in `gerak/dom` wraps the page's clock. It counts only gaps between two frames
  in a row that the engine drew, so a page at rest raises no false alarm, and says for each `part` of the page how many
  came late, the worst, and the script time. `showFrames` shows it on the page, for a phone with no tools attached.
- **`"ahead"` costs nothing while it waits.** The writer draws the node at opacity 0.001 for 250 ms and then holds it at 0
  with `will-change: opacity`.
- **A docs section, "On a phone",** and a skill reference hold what the gorengan site taught.

### R4: big pages

- **An element at rest is not worked out** (D12). It is at rest when its last frame left it with nothing moving and no call
  or value has touched it since. A derived element is at rest while its inputs are.
- **`engine.deriveAll(nodes, inputs, fn)`**: one function gives the poses of many elements and runs once for all of them.
- **`engine.group()`**: a set of elements that others can derive from while members join and leave.
- **`engine.dispose()`** ends an engine for good, for a page that comes and goes.
- **`sideEffects: false`** and a minified `dist/gerak.browser.min.js`.

### R5: checks

- **Page script steps:** `{ "drag": selector, "by": [dx, dy] }` with a mouse or a finger, and `{ "key": name }`. The page hears each
  move at the time of the frame it shows in, so a throw goes as far at 30 fps as at 60.
- **Motion script steps:** `{ "gesture": [steps] }`, inside which no pass waits for rest, so a throw keeps its speed.
- **A sweep that starts elsewhere than its input stands** moves it in one frame. Jumps in the 500 ms after it, in which a
  smoothed input lands, are the script's: `notes` names the sweep and they do not count. On the gorengan site this takes
  410 findings to 22.
- **`gerak docs` prints a section** by its heading, so an agent reads "On a phone" without opening the whole page.
- **The motion check plays its passes at the same time:** the slow and the reduced pass each in a worker that judges its
  own frames, the overlapping and half-rate ones beside each other here, since those are compared frame by frame. On the
  gorengan site: 62 s to 18 s.
- **A loading screen plays to its end.** A page that is not ready after 500 ms gets animation frames while the tools wait, and
  their time 0 comes after it. The gorengan site's page check gave up at its loading screen until now.
- **A real session that crashes** keeps the frames it had and names the burst.

### R6: skills that show how

- **A skill page shows whole files where it can:** the motion module, its script and, for a first page and for touch, the
  page itself. A fence names its file (```` ```js motion.js ````), and tests run those files in a folder that has `gerak`
  installed, so an example cannot go stale. `examples/hands` stays the big one.
- **References by need:** `start.md`, `touch.md`, `derived.md`, `reduced-motion.md` and `phone.md` join the four that were there.

### Left out

- **A camera for a set of elements** (item 14). A parent node moved by one element does it in the DOM and in Three.js; the
  gorengan site needed two layers of one cart, which a group derive covers.
- **Size and corner changes without stretching.** View transitions in the browser cover the common case, and no page has
  asked.

## Invariants

| Id | Invariant |
| --- | --- |
| E113 | A held element stays under the pointer by the px it was picked up at, whatever moves under it, and leaves the hand with no jump and at the speed it had. |
| E114 | A swipe scrolls the page and never picks up; a finger that rests, or pulls along `axis`, picks up and the page stays; a press that did not move is a click. |
| E115 | `glide` and `snapTo` land exactly on a bound or a stop, start at the speed they are given, and draw the same frames at any rate. |
| E116 | With reduced motion on, no key but `opacity` changes on a run that the clock drives, except at the run's start; an engine that never turned it on behaves as before. |
| E117 | The recorder counts a gap only between two frames in a row that the engine drew. |
| E118 | A node drawn `ahead` holds its drawing at opacity 0 once drawn, and shows with no other write when its opacity rises. |
| E119 | Skipping elements at rest writes the same poses at the same frames as working every element out. |
| E120 | `deriveAll` calls its function once a frame for all its elements, and only when an input changed; a member that joins or leaves a group shows in the next frame. |
| E121 | After `dispose`, an engine asks for no frame, writes nothing, and its calls do nothing. |
| E122 | A `drag` step reaches the page as pointer events a person's would, and a jump that only the script made is named as the script's. |
| E123 | Every file a skill page shows whole runs as it stands: a module passes the motion check, a page the page check. No import in a skill names what `gerak` does not export. |

## Status

- [x] R1: hands; E113, E114, E115.
- [x] R2: reduced motion; E116.
- [x] R3: phones; E117, E118.
- [x] R4: big pages; E119, E120, E121.
- [x] R5: checks; E122.
- [x] R6: skills that show how; E123.
