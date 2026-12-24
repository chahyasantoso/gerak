# A page that keeps up on a phone

Read this when a page must be smooth on a phone, or when somebody says it stutters, flickers or shows parts late. Look each
export up with `npx gerak docs <name>`; engine.md "On a phone" has the reasons.

## First let the phone say it

The checks say whether motion is right, not whether a phone keeps up. Put `createFrameRecorder` around the clock and
`showFrames` on the page behind a query (`?frames`), name the sections with `part`, and ask for a screenshot of the box after
one slow scroll. Then change what it points at, one thing at a time, and look again.

| The box says | So |
| --- | --- |
| Late frames, `script` near the length of a frame | The page's own work: `engine.deriveAll` for what is laid out together, less in each `derive`, fewer elements |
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
  own browser mean too little memory; `--force-gpu-mem-available-mb=56` shows it in Chromium.

## What only a phone does

- **The address bar** changes the height in the middle of a scroll. Lay out once for `100svh`, reach to `100lvh` with what
  fills or waits below, and ignore a `resize` that changes only the height.
- **A swipe is slanted.** Do not use `touch-action: pan-y` to pick things up; `drag` waits for a finger that rests.
- **Everything a finger does needs a check with a finger:** `drag` steps with `"pointer": "touch"` in a page script.
