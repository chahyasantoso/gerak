# Timing: even steps, pages that sleep, and time that pauses

## Goal

Someone building an animated page with `gerak` gets motion that moves evenly while the page is busy, ambient motion
that stops while nobody sees it and goes on from where it was, and a page that asks for no frames while it is still.

The round comes from three places: the comparison with the Flutter port (`C:\Data\dev\gerak-flutter`), the backlog
items D38, D39, D68 and D72 in [deferred-plan.md](deferred-plan.md), and the gorengan site. The owner asked for it on
2026-12-23.

## Decisions

- **Order and branches.** The base branch is `claude/timing-base`. Each batch is one pull request into it, in the order
  below. The owner decides when the base goes into `main`.
- **Every batch** passes `npm run check` and `npm run check:browser` before its pull request.
- **API shapes below are the decisions.** If a test shows that a shape cannot keep an invariant, the shape changes in
  this plan first.

### T1: a steady clock

`createFrameClock` reads `performance.now()` when its frame callback runs. Work that runs earlier in the frame delays
that read by a different amount each time, so motion takes uneven steps while the screen refreshes evenly.

- **In a tick,** `now()` is the time the browser gives the frame's callbacks, the same for every read in it.
- **Between two frames of a motion,** `now()` stays at the last frame's time. A call made there changes what is on
  screen and does not push the next frame past its own time.
- **With no frame waiting, or 100 ms after the last one,** `now()` runs on by itself.
- **It never goes back.**
- **The page tools' virtual time** keeps its exact time between frames, since a tool plays each step at its own time
  and compares frame rates. The tools own that time and say so; the clock reads it.

Motion tied straight to the scroll position does not change: it has no time in it.

### T2: a follow at rest lets the page sleep (D72)

A move that has nothing of its own left to do can say so. The engine then counts the run as at rest, and what it reads
keeps the page awake while that moves.

- **One owner.** A segment holds `restsAfter`: the ms from which the move's pose changes only with what it reads through
  `world`, or `undefined` for every other move. It replaces the flag for a derived element's own run, which rests from 0.
- **`follow`** rests once it has caught its target, from its `ms`.
- A move wrapped by `loop`, `stepped` or `scrub` says nothing, so it keeps the page awake as before.
- When an element that others read is removed, one more frame is drawn, so a run left without its target still reports.

### T3: the page check names what else animates a node (D68)

- When a DOM node's drawn opacity or transform is not the written one, `differs` names each animation on that node that
  sets the property: a CSS transition by its property, a CSS animation by its name, a script's animation by its `id`.
- Only the node's own animations count. An ancestor's does not change the node's computed opacity or transform.
- A stylesheet `!important` rule or another script's inline style has no animation, so that finding stays as it is.

### T4: time that pauses (D38)

- **`engine.pausableTime({ running? })`** gives a `PausableTime`: a `Signal` of the ms it has run, from 0 where it is
  made, with `running`, `pause()` and `resume()`. Pausing a paused time or resuming a running one does nothing.
- **A run on it** (`run(move, params, { time })`) takes its `t` from the ms that time has run since the run started. It
  holds its pose while paused, lets the page sleep, and goes on from there with no jump. A finished move ends as on the
  clock. `at` stays a clock time.
- **`watch` and `cross`** work on it. It cannot weight a lane or feed `engine.smooth`: both throw a `TypeError`.
- **Same calls, same frames.** Making, pausing and resuming are recorded calls, and `replay` plays them.
- **A move that reads another element at `start.at + t`** needs the clock, so `follow` stays a move for clock runs.
- **`pauseWhenHidden(time, element)`** from `gerak/dom` pauses the time while the element is off screen or the tab is
  hidden, and resumes only what it paused. It returns a function that stops it.

### T5: does scroll-driven motion draw one frame late? (D39)

A test, not a build. On the gorengan site, compare the scroll position the browser shows in a frame with the scroll
position the poses of that frame were made from. The result goes to the owner before any fix.

### T6: the scroll reaches a module in its own frame (D39)

- **`scroll.onChange(fn)`** calls `fn` with the number at once, and then in the scroll event itself. The browser sends that
  event before the frame's callbacks, so what `fn` sets is drawn in the same frame.
- It takes a function, not a value to set (`into`), because a module gives the page an input function, and a page may map
  the number first, as the gorengan site does.
- `engine.watch` stays as it is: it reports a frame that was drawn.

## Invariants

| Id | Invariant |
| --- | --- |
| E105 | With frame callbacks that run late by any amount, a motion on `createFrameClock` steps by the frames' own times. Its time never goes back, and a call between two frames does not move the next frame. |
| E106 | A page asks for no frame once every run left is a `follow` that has caught a target at rest; it wakes with the target. |
| E107 | A `drawnDiffers` finding names the CSS transition, CSS animation or script animation that sets the property. |
| E108 | A run on a paused time holds its pose and asks for no frame; resumed, it plays on as if the pause had not been, and a replay gives the same poses. |
| E109 | `pauseWhenHidden` pauses a time only while its element is out of sight, and never resumes one the page paused before. |
| E110 | What `scroll.onChange` sets is drawn in the frame of that scroll, never a frame later. |

## Status

- [x] T1: the steady clock; E105. In Chromium, with 0 to 6 ms of random work in each frame, the spread of the steps
  (standard deviation) went from 2.8 ms to 0.06 ms.
- [x] T2: a follow at rest; E106.
- [x] T3: naming the animation; E107.
- [x] T4: pausable time; E108, E109.
- [x] T5: the scroll delay measured on the gorengan site, in Chromium on a PC, during a steady scroll. Every frame drew
  the scroll position of the frame before (54 of 54 at phone size, 71 of 71 at desktop size). With the module fed in the
  scroll event instead, every frame drew its own. The site's smoothed picture then trails the scroll by 88 ms instead
  of 102 ms at phone size, and 170 ms instead of 192 ms at desktop size. The owner then asked for the fix.
- [x] T6: `scroll.onChange`; E110.
