# Reels, timelines and scenes that play

Read this for a video or reel rendered to frames, and for a scene the page plays, pauses, loops or lets a visitor
scrub. Look each export up with `npx gerak docs <name>`; this page says which one a need calls for and how they
combine.

## What the need calls for

| Need | Use |
| --- | --- |
| A reel or video: frames to hand to ffmpeg | `npx gerak render . index.html --ms <n> --fps <n> --out frames`, with the page's motion running on `createFrameClock` |
| Check a reel is deterministic and look at it | `--verify` and `--sheet sheet.png` on the same `npx gerak render` command |
| A reel that loops | `--loop`: frame 0 must match the last frame byte for byte |
| A motion that starts at a chosen moment | `run` with `{ at }`: a time in ms the page computes, such as `clock.now() + 200` |
| Parts that enter one after another | `stagger` for the delays, each run started at `start + delay` |
| A scene to play, pause and seek | `createTimeline`, driven by `timeline.play()`, `timeline.pause()`, `timeline.seek(ms)` and `timeline.onTime(fn)` |
| A scene that repeats | `createTimeline({ loop: true })` for a whole scene; the `loop` move for one repeating motion |
| A bar a visitor drags through the scene | `scrubber(timeline)` |
| Title letters or words entering | `splitText`, then `stagger` over the spans |
| Data the page loads itself (an image, a file) before the first frame | `ready(promise)`; fonts and the network are already waited for |
| A random scatter in a scene | `seeded`: a timeline rebuilds, so the same numbers must come back |

## How the pieces go together

- **A reel is a page.** `npx gerak render` plays the page on virtual time and writes a PNG per frame, so the motion is made
  of the same exports as anything else. The simplest reel makes every run at the clock's time plus an offset, as the
  scene in `examples/reel` does, and needs no timeline: a single `play(start)` function, called once.
- **When to reach for a timeline.** Only when something must seek, pause or loop: a timeline rebuilds its scene
  on a manual clock, so a seek to any time shows the right poses at once. A reel that plays once
  straight through is simpler as plain runs.
- **The build runs again.** A looping timeline builds once at the start and again on every wrap and every backward
  seek, so a build must make the same scene each time: take scatter from `seeded`, never from `Math.random()` or
  the page's clock. Everything in the build is in scene time (ms from 0), and calls on the engine after the build
  returns are lost at the next rebuild.
- **Leaving a scene.** `remove` has no time in a build and takes the node out at scene time 0, so a scene leaves by
  running to `opacity: 0` or out of view, which keeps the node in the page for every time.
- **Timeline plus a scrub bar.** `scrubber(timeline)` pauses the timeline and seeks it from the range input; keep
  its returned function and call it to remove the bar.
- **Same frames at any rate.** A reel at 30 and 60 fps draws the same poses because a pose depends only on the calls
  and when they were made. A motion that reads the real time, counts frames or draws random numbers does not,
  and `npx gerak check` reports it as a frame-rate difference.
- **Loop point.** For a seamless loop the poses at the first and last frame must match: end the scene where it began,
  or use `oscillate` or the `loop` move for the parts that repeat.

## Other pieces a reel meets

- `npx gerak render` draws Three.js pieces in software (SwiftShader), with or without a GPU, so a shader may look different
  from the page on a real GPU screen.
- A reel's own size is the `--size` flag; set the page's body to that size so nothing is cropped.
- Audio is not part of gerak: `npx gerak render` writes frames, and ffmpeg takes the frames as an image sequence beside an audio
  file.
