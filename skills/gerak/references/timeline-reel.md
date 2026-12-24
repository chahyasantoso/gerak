# Reels, timelines and scenes that play

Read this for a video or reel rendered to frames, and for a scene the page plays, pauses, loops or lets a visitor
scrub. Look each export up with `npx gerak docs <name>`; this page says which one a need calls for and how they
combine. The engine.md sections "Timeline" and "Checking a page" (A reel) have the rules.

## What the need calls for

| Need | Use |
| --- | --- |
| A reel or video: frames to hand to ffmpeg | `npx gerak render . index.html --ms <n> --fps <n> --out frames`, with the page's motion running on `createFrameClock` |
| Frames to video | ffmpeg reads `frames/frame-%05d.png` at `-framerate <fps>`: engine.md "Checking a page", A reel |
| Check a reel is deterministic and look at it | `--verify` and `--sheet sheet.png` on the same `npx gerak render` command |
| A reel that loops | `--loop`: compares poses across the seam under the jump rule on a looping timeline, otherwise frame 0 against the last frame byte for byte |
| A motion that starts at a chosen moment | `run` with `{ at }`: a time in ms on the engine's clock, such as `engine.time().current + 200` |
| Parts that enter one after another | `stagger` for the delays, each run started at `start + delay` |
| A scene to play, pause and seek | `createTimeline`, driven by `timeline.play()`, `timeline.pause()`, `timeline.seek(ms)` and `timeline.onTime(fn)` |
| A scene that repeats | `createTimeline({ loop: true })` for a whole scene; the `loop` move for one repeating motion |
| A layer drawn on 8 or 12 fps under a smooth camera | `stepped(move, { fps })`: every stepped layer at that rate steps on the same global ticks, and the motion check checks its keys on that grid (a fast move over one or two drawings still takes a limit or steps) |
| A bar a visitor drags through the scene | `scrubber(timeline)` |
| Title letters or words entering | `splitText`, then `stagger` over the spans |
| A timeline on a page visitors get | `engine.reduceMotion(reducedMotion())` as the first line of the build, since each build has an engine of its own; [reduced-motion.md](reduced-motion.md) |
| Data the page loads itself (an image, a file) before the first frame | `ready(promise)`; fonts and the network are already waited for, and a loading screen plays to its end meanwhile |
| A random scatter in a scene | `seeded`: a timeline rebuilds its scene, so the same numbers must come back |

## How the pieces go together

- **A reel is a page.** `npx gerak render` plays the page on virtual time and writes a PNG per frame, so the motion
  is made of the same exports as anything else. The simplest reel is one function that starts every run at
  `start + offset` on the frame clock, called once, and needs no timeline.
- **When to reach for a timeline.** Only when something must seek, pause or loop: it rebuilds its scene on a manual
  clock, so a seek to any time shows the right poses at once.
- **The build runs again.** A timeline rebuilds on every backward seek, looping or not (a loop's wrap is one), so
  the build must make the same scene each time. What a build can and cannot do is in engine.md "Timeline".
- **Timeline plus a scrub bar.** `scrubber(timeline)` pauses the timeline and seeks it from the range input; keep
  its returned function and call it to remove the bar.
- **Same frames at any rate.** A reel at 30 and 60 fps draws the same poses because a pose depends only on the calls
  and when they were made. A motion that reads the real time, counts frames or draws random numbers does not,
  and `npx gerak check` reports it as a frame-rate difference.
- **Loop point.** For a seamless loop the poses at the first and last frame must match: end the scene where it began,
  or use `oscillate` or the `loop` move for the parts that repeat.
- **Leaving a scene.** End an element's life at a scene time with `remove(..., { at })`, such as
  `el.remove(easeTo, { to: { opacity: 0 }, ms: 300 }, { at: 1200 })`; the timeline keeps its place so seeking back
  restores it, and `timeline.dispose()` frees every kept place when the page is done with the timeline.

## Other pieces a reel meets

- `npx gerak render` draws Three.js pieces in software (SwiftShader), with or without a GPU, so a shader may look
  different from the page on a real GPU screen.
- A reel's own size is the `--size` flag; set the page's body to that size so nothing is cropped.
- Audio is not part of gerak: ffmpeg takes the frames as an image sequence beside an audio file.
