# Check: a browser check that says what it checked and catches motion that is smooth but wrong

## Goal

An agent checking a scroll or interaction page runs `gerak check` and trusts a clean result, because the report says
what it followed and how, covers what every writer draws, and fails on motion in the wrong place, not only on jumps.
A failing report names the node, its box, the time and the scroll, so the agent fixes it without a probe script.

On the reef site (`C:\Data\dev\gerak-reef`, `findings.md`) the browser check took about 45 s a run and decided
nothing about the motion: its script followed the reef title and a few buttons, its two real-time sessions played
identical steps, its jump rule could not fire on nodes that move with the scroll, and `longestGap` measured software
WebGL drawing, which workers chased. The owner's notes were about smooth motion in the wrong place: an octopus never
shown, fish over the cards and outside their section, the shell over headlines. HyperFrames (HeyGen's HTML-to-video
framework) answers the same problem by seeking instead of playing, failing a sweep where nothing moves, demoting a
finding seen once, and checking layout without a file.

Built in this order: the reader (D35), then how `check` runs and reports (D32), then the derived rules (D34).
Backlog entries: `deferred-plan.md` D20, D28, D32, D34, D35.

## Decisions

### One reader for every writer (D35)

- `core` exports `registerReader(reader)`. A reader takes node names and returns, per node `name#n`: the drawn box
  in viewport CSS px, drawn opacity, `hidden`, the last pose its writer wrote, the element that draws it (the DOM
  node or the writer's canvas), and `differs`, a reason when its drawn state is not its written pose.
- `createDomWriter`, `createThreeWriter` (with `view`) and `createCanvasWriter` implement it; a particle's box is its
  drawn size at its pose. `registerThreeReader` folds into it. `engine.md` shows a custom writer implementing it.
  A writer holds no strong reference to a node after `detach`.
- A node's name: a DOM node's `id`, a Three.js object's `name`, a canvas particle's string `name` field. `#n` keeps
  nodes of one name apart.
- A script names followed nodes the same way for every writer: `follow` (names) beside `track`/`name` (a selector
  and an attribute, for a group of DOM elements). `three` stays as an alias of `follow`. A `track` element a DOM
  writer wrote is read through that writer's reader.
- Each writer's reader is the one owner of `differs`, since only it knows how it draws; `tools` owns persistence and
  the finding.

### How `check` runs (D32)

- **Virtual time decides `clean`.** The slow and overlapping passes play on virtual time at 60 fps, each step at its
  own time, read after every frame. Real-time play is gone from the gate; `--real` adds one real-time session, played after
  them, whose jumps are reported as info and whose page errors, or the error that stopped it, as `realErrors`.
- **No duplicate pass.** The slow pass plays only when a click, hover or scroll step has `after` above 0; otherwise
  it would equal the overlapping pass. The report lists the passes played. Probes and frames are taken in the
  overlapping pass.
- **GPU.** `check` launches Chromium with `--use-angle=default` and the SwiftShader fallback, so it draws on the GPU
  when one is present; the report names the renderer WebGL reports. `launch()` with no mode keeps SwiftShader. `render` and `replay` keep SwiftShader, since byte-identical frames (E38) need
  it. Measured on the reef build: SwiftShader 50 ms median per frame, an RTX 3050 16.7 ms, steady.
- **The report** holds what decides `clean` plus coverage: `clean`, `followed` (`{ elements, nodes, moved }`),
  `passes`, `renderer`, `jumps`, `settledOff`, `findings`, `errors`. `longestGap`, `idleFrames` and frame counts move
  behind `--diagnostics`. Every finding carries the node name, its box, the time and the scroll.

### What fails (D32, D34)

- **Nothing followed.** A script whose selector and names match no node in any frame is one error naming them; a
  selector or name that alone matches nothing in any frame is an error naming it. A page may add its nodes later,
  so matching nothing at load is no error.
- **Nothing moved.** A run in which no followed node moves is an error: clean would only mean no page errors. A node
  moved when, between two reads, its box moved over 1 px both in the viewport and relative to the page (its viewport
  move plus the scroll), so a still fixed node and a still node in the flow have not moved.
- **Drawn differs from written.** A followed node whose drawn state differs from its writer's last pose: a Three.js
  object the pose shows but its own or an ancestor's `visible` hides, a DOM node whose computed opacity or transform
  differs from the written one, or `display: none` under a shown pose. This is two owners for one pose at run time.
- **Held over text.** A shown, followed node whose box covers an element with visible text for longer than
  `holdMs` (default 300 ms) or `holdScroll` (default 5% of the scroll range). `data-gerak-allow-overlap` on either
  element allows it. Text is an element with a non-blank text node of its own, shown at opacity above 0.05, outside
  followed nodes; its box is its text's range. Covers: the boxes overlap by at least half the smaller one's area,
  and at the overlap's centre the element that draws the node is above the text element.
- **Persistence.** "Drawn differs" needs the state on two reads in a row, and "held over text" beyond `holdMs` or
  `holdScroll`; a shorter run is reported as info. A jump stays a one-frame finding by its own rule.
- **In view.** A Three.js object's drawn box is its visible descendants' geometry, so a group whose meshes are all
  hidden reads hidden; `visible` false under a shown pose differs only while its box is in the viewport.

### Frame cost on the real clock (D20)

`check --real --diagnostics` reports, from its real-time session on the launch's renderer, the frame time per span of
the scroll (each tenth of the range, or each element named in `spans`): median and 95th percentile in ms, and the
frames over 1/30 s. It replaces the reef site's own probe (`tools/probe-sections.mjs`) and `longestGap`. It never
decides `clean`: real frame cost depends on the machine.

### `replay` and live input (D28)

`replay` compares 60 and 30 fps exactly, except for scripts with scroll or hover steps, where a difference under
`near` px is no finding: the browser delivers those events with the frames it draws, so the sets land at different
times (`engine.md`, Same calls, same frames).

## Invariants

| # | Invariant | Owner | Test |
| --- | --- | --- | --- |
| E57 | `registerReader` readers of the DOM, Three.js and canvas writers and of a custom fixture writer return each written node's box, opacity, `hidden` and last written pose; `check` follows nodes of all four by name; a script using `three` gives the same result as before. | `core` (reader), `dom`, `three`, `tools` | `reader-browser.test.ts` with a page using all four writers |
| E58 | `clean` is decided by virtual-time passes only; a script with no `after` above 0 plays one pass; the report lists `passes`, `renderer` and `followed`; `longestGap` and `idleFrames` appear only under `--diagnostics`; `check` launches with the GPU flags and the SwiftShader fallback, and `render`, `replay` and `launch()` with SwiftShader only. | `tools` | `check-runs-browser.test.ts`; `launch.test.ts` for the flags |
| E59 | A script matching nothing in any frame is one error naming its selector and names, and a name alone matching nothing is an error naming it; a page whose followed nodes only scroll with the page is an error; a page moving one followed node is not. | `tools` | `check-coverage-browser.test.ts` |
| E60 | Each fixture (a Three.js object hidden by `visible` under a shown pose, a DOM node whose opacity CSS overrides, `display: none` under a shown pose) gives one "drawn differs" finding with name, box, time and scroll; the same pages without the conflict give none; a conflict at one read only is info. | `tools`, each writer's reader | `check-drawn-browser.test.ts` |
| E61 | A followed node held over a paragraph beyond `holdMs` gives one "held over text" finding; passing over it within one read gives none; `data-gerak-allow-overlap` on either element gives none. | `tools` | `check-overlap-browser.test.ts` |
| E70 | With `--real --diagnostics`, a fixture page that burns 40 ms a frame inside one scroll span reports that span's median above 33 ms and the other spans below it; without `--diagnostics` no frame times appear, and they never change `clean`. | `tools` | `check-frames-browser.test.ts` |
| E62 | `replay` of a page smoothing a scroll value is clean at 60 and 30 fps when differences stay under `near`; a time-driven page is still compared exactly and a 1 px difference is reported. | `tools` | `replay-input-browser.test.ts` |

## Out of scope

- **`expect` lines** (`{ "inside": "fish", "within": "#reef" }`, `{ "shownWhile": "octopus", "inView": "#octopus" }`):
  intent the code cannot state, written from the brief before the motion. Built when a brief needs a containment or
  visibility rule the derived rules miss (the reef brief has one); `check` will print the lines it checked.
- Contrast, craft and audio checks of the HyperFrames kind.

## Docs

`engine.md` (Checking a page) is rewritten with the build: `follow`, the passes, `--real`, `--diagnostics`, the
report fields, each failure and its fix, `data-gerak-allow-overlap`, and the reader for custom writers.
`AGENTS.user.md` and the `gerak-check` skill (`skills-plan.md`) say: 0 followed means nothing was checked, and clean
is not a reason to ship; look at the sheet.

## Status

- [x] E57 reader.
- [x] E58–E59 runs, report and coverage.
- [x] E60–E61 derived rules.
- [x] E62 replay tolerance.
- [x] E70 frame cost on the real clock.
- [x] The reef site's `checks/smoke.json` names its nodes and `check` is run on it as the acceptance case: it follows
  13 elements and 11 nodes in 20 s on the GPU and is clean. A node over less than half its box on text is no
  finding (owner, 2026-12-04); the sheet shows it.
