# Gaps: what the engine does not cover yet, and how each closes

## Goal

An agent or developer building a page with gerak meets these gaps as motion they must write by hand or cannot make
at all. This plan lists each gap with the way it closes; a gap is built only when this plan marks it decided.

## The gaps

| # | Gap | Today | How it closes | State |
| --- | --- | --- | --- | --- |
| 1 | One element follows, carries or attaches to another | A move can compute a leader's path itself, and loses it when the leader is re-aimed | `poseOf`, below | **decided** |
| 2 | A layout change (a list reorders, a container reflows) | A pose is an offset from layout, so the element jumps to its new place | The app tells the engine an element's layout moved by `dx, dy`; the engine adds the opposite offset to its rest and lets it settle, so the element stays put and then travels | open |
| 3 | Reading where an element is now | `poseOf` gives its pose; its place on the page needs the DOM | Partly closed by gap 1; a page position waits on gap 2 | partly closed by 1 |
| 4 | Paths: a cubic Bézier, an SVG path, even speed along a curve | A custom move with the app's own maths | `moves` gains `along(path)`: a parsed path with arc-length progress, copied with its tests from the previous repository's path code | open |
| 5 | Numbers the writer cannot put on an element: colour, text, `z-index`, SVG attributes | CSS variables carry numbers; `z-index` needs an integer variable; text and SVG `d` are out | The DOM writer maps a few named numbers (`z` to `z-index`, rounded) and the docs show colour through CSS variables per channel | open |
| 6 | SVG elements in the writer's types | It writes them at runtime, but is typed for `HTMLElement` | Type the writer for any element with inline style | open |
| 7 | A drag's release speed | A value gives the position, not the speed it was let go at | A value keeps its last two sets, so a run started from it can read a speed | open |
| 8 | Physics between elements: collisions, springs between parts | Not covered | Its own plan, when a brief needs it | open |
| 9 | 3D (CSS 3D `z`/`rotateX`/`rotateY` and WebGL), rigs and IK, scroll timelines, the compositor hand-off | Listed as not in the engine plan; 2.5D needs manual projection | Their own plans, when a brief needs them (CSS 3D writer before full WebGL) | open |
| 10 | Periodic and seamless-loop ambient moves | Hand-write trig and modulo wrapping per element (`Math.sin`, `% ms`) | `moves` gains `oscillate` and `loop(move, { ms })` combinators | open |
| 11 | High-frequency trails and particles (ripples, sparks, rain) | `el.remove()` destroys DOM nodes one by one; doesn't scale to hundreds of particles | A `Canvas2DWriter` (or pooled sprite `Writer`) so `gerak` drives particles without DOM churn | open |
| 12 | Verifying a seamless loop in `gerak render` | Render `t = 0` and `t = ms` and compare hashes by hand | `gerak render --loop` checks that the first and last frames match | open |

## Gap 1: follow

- **`poseOf`.** Every move is called as `move(t, start, params, world)`. `world.poseOf(element, time)` is the pose
  `element` shows at clock time `time`: its offset from its own layout place, composed over all its lanes, exactly
  what the writer is given at that time. It throws for a time older than the engine keeps (the last frame minus
  1 ms) and when elements follow each other in a loop.
- **Reading it in a move.** A clock run reads another element at its own time, `start.at + t`. A run on a value has
  no clock time, so it does not follow.
- **The layout rule.** `poseOf` is an offset from the followed element's own layout place. A follower laid out at the
  same point lands on it; one laid out elsewhere adds the difference in its offset.
- **`follow` in `moves`.** `follow({ target, offset, ms, props })` joins the target's pose plus `offset` over `ms`,
  from where the follower is and as fast as it moves, and then stays on it; it never returns `null`.
- **Engine changes it needs.** The tick composes every element before it detaches or prunes any; a call on one element
  makes every element settle what started and forget and relearn what started at or after the call's time; the search
  for a finished move's last pose starts from the last time the engine saw it return one, never from 0.

| # | Invariant | Owner | Test |
| --- | --- | --- | --- |
| E12 | `world.poseOf(element, time)` is what that element shows at `time`, and a run that follows it stays on it through the leader's re-aims, at any frame rate and in replay. | `core` engine | `poseOf` equals the written pose at sampled times; a follower with an offset sits exactly on its leader after the catch, through a re-aim, with no step above 0.5 px; two frame schedules with calls between frames give equal poses; a recorded follow replays the same; a follow loop throws from `run` and leaves nothing; a finished follower rests at the same pose on every schedule |

The catch blend of `follow` is owned by `moves`, with its unit tests.
