# A page that keeps up on a phone

Read this when a page must be smooth on a phone, or when somebody says it stutters, flickers or shows parts late. Look each
export up with `npx gerak docs <name>`; engine.md "On a phone" has the reasons.

## First let the phone say it

The checks say whether motion is right, not whether a phone keeps up. Put `createFrameRecorder` around the clock and
`showFrames` on the page behind a query (`?frames`), name the sections with `part`, and ask for a screenshot of the box after
one slow scroll. Then change what it points at, one thing at a time, and look again.

```js
import { createEngine } from "gerak";
import { createDomWriter, createFrameClock, createFrameRecorder, showFrames } from "gerak/dom";

const looking = new URLSearchParams(location.search).has("frames"); // the page's address with ?frames
const clock = createFrameClock();
const recorder = looking ? createFrameRecorder(clock, { part: sectionInView }) : undefined;
const engine = createEngine({ clock: recorder?.clock ?? clock, writer: createDomWriter() });
if (recorder !== undefined) showFrames(recorder);

/** The id of the section in the middle of the view: what the box calls each part of the page. */
function sectionInView() {
  const middle = innerHeight / 2;
  const sections = [...document.querySelectorAll("section")];
  return sections.find((section) => section.getBoundingClientRect().bottom > middle)?.id ?? "end";
}
```

| The box says | So |
| --- | --- |
| Late frames, `script` near the length of a frame | The page's own work: `engine.deriveAll` for what is laid out together ([derived.md](derived.md)), less in each `derive`, fewer elements that move at once |
| Late frames, `script` small | The browser is drawing: see below |
| One very late frame as something appears | `writer.drawing(node, "ahead")` a moment before, once its pictures have loaded |
| A `slow:` line that names a script | That script, on the frame's way: move it to before the motion or after it |

## What a phone draws cheaply

- Move, turn, scale and fade nodes with `will-change: transform` in their CSS. Bake shadows, masks and filters into the
  picture; do not animate `width`, `filter`, `box-shadow` or `clip-path` over a large area.
- A picture that is squeezed or turned for long: draw it once on a canvas and move the canvas.
- A scrim or anything that fades over the page: `will-change: opacity`.
- A font that changes width: write the width in steps (a `custom` key that rounds) and make up the rest with `scaleX`.
- Under an opaque panel: `writer.drawing(section, "none")`, and `"auto"` before the panel leaves. Parts missing on an app's
  own browser mean too little memory; `--force-gpu-mem-available-mb=56` shows it in Chromium. `"none"` sets
  `visibility: hidden` and frees GPU drawing memory only, not network downloads or image decoding — pair off-screen
  sections with lazy asset hydration (`data-src` / `[data-warm]`).

A large panel that the scroll brings in, over a section it then covers:

```js
import { scrollValue } from "gerak/dom";

const scroll = scrollValue(engine, { section: story, span: "pin" });
panelPicture.decode().then(() => writer.drawing(panel, "ahead")); // loaded and drawn before it is on its way
scroll.cross(0.9, (way) => {
  // From here on the panel covers the section: the phone may forget its drawing.
  writer.drawing(covered, way === "forward" ? "none" : "auto");
});
```

## First frame

- **Two-stage boot:** mount only what shows at initial scroll (`v = 0`), reveal the opening DOM text and LCP at once,
  and load later scenes with `import()` on first interaction (keeping an upfront path for deep links and restored
  scroll). 3D goes there whole before any of it is simplified: [3d.md](3d.md), "Boot budget".
- **Per-act asset warming:** cold / warm / on — keep `writer.drawing(node, "none")` paired with `data-src` /
  `[data-warm]` hydration a few screens ahead, `decoding="async"`, explicit width and height attributes, and
  `display: none` on hidden decorative fallbacks while the animated stage runs.
- **Composited overlays and network hints:** fade loading overlays with `opacity` only plus `pointer-events: none`
  (never transition or animate `visibility: hidden`), and add preconnect links lazily for hosts used only after Stage 1.
- **Audit it:** `npx gerak check . index.html script.json --real --diagnostics` reports startup boot long tasks,
  initial transfer bytes, LCP, and non-composited animations in `diagnostics` (`diagnostics.real.boot`), and what
  the script's first input sets off, where the second stage loads (`diagnostics.real.firstInput`).

## What only a phone does

- **The address bar** changes the height in the middle of a scroll. Lay out once for `100svh`, reach to `100lvh` with what
  fills or waits below, and ignore a `resize` that changes only the height.
- **A swipe is slanted.** Do not use `touch-action: pan-y` to pick things up; `drag` waits for a finger that rests.
- **Everything a finger does needs a check with a finger:** `drag` steps with `"pointer": "touch"` in a page script.
