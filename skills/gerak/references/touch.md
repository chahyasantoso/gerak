# Dragging, throwing and snapping

Read this for anything a visitor moves by hand. Look each export up with `npx gerak docs <name>`; engine.md "Dragging" has
the rules.

## What the need calls for

| Need | Use |
| --- | --- |
| Pick something up, move it, let it go back to what it was doing | `createHand(engine, element)` in the module, `drag(node, hand)` on the page, `hand.drop()` with no move |
| Throw it, and let it slide on and stop | `hand.drop(glide, { min, max })` |
| Land on a slot, a page, a sheet's height | `hand.drop(snapTo, { stops })`; `landing` says which one before it gets there |
| A list or sheet that stretches past its end | `band` on the hand |
| A slider, or progress by hand | `drag(node, { grab, move, drop })`, where moving sets an `engine.value` |
| A dial | `carry` on `rotate` with an `engine.value` of the degrees turned while held, `springTo` with `wrap: { rotate: 360 }` to a setting |
| A spring by how it should feel | `springFeel(ms, bounce)`, spread into `springTo` or `snapTo` |
| A pile that others make way for | [derived.md](derived.md) |
| Cards that trade places while one is held | each card's slot as a place to spring to in its hand's lane, `hand.drop(springTo, { to: slot })` for the held one |

`examples/hands` in gerak's folder (`node_modules/gerak/examples/hands` when it is linked) has all of these on one page: snacks to
throw, a carousel, a dial, a list to sort and a sheet.

## A photo to throw and a carousel, whole

The hand is in the module, so the check can throw on numbers. gerak's own tests run these files as they stand here.

```js motion.js
import { clamp, createHand, glide, landing, snapTo, springFeel, springTo } from "gerak/moves";

const REACH = 150; // px the photo may end from where it lies
const WIDTH = 240; // px of a page of the carousel
const STOPS = [0, -WIDTH, -2 * WIDTH];
const CALM = springFeel(400, 0.1);

/** A photo to throw: it slides on, and springs back when it would end too far. */
function photo({ engine, node }) {
  const hand = createHand(engine, engine.element(node("photo"), { x: 0, y: 0 }));
  const ends = { min: { x: -REACH, y: -REACH }, max: { x: REACH, y: REACH } };
  return {
    grabPhoto: hand.grab,
    movePhoto: hand.move,
    dropPhoto: () => hand.drop(glide, ends),
  };
}

/** Pages side by side: a swipe lands on one, and stretches past the last. */
function carousel({ engine, node }) {
  const strip = engine.element(node("strip"), { x: 0 });
  const band = { x: { min: Math.min(...STOPS), max: 0, give: 60 } };
  const hand = createHand(engine, strip, { axis: "x", band });
  let page = 0;
  return {
    grabStrip: hand.grab,
    moveStrip: (dx) => hand.move(dx, 0),
    dropStrip: () => {
      page = STOPS.indexOf(landing(strip.pose().x, hand.speed.x, { stops: STOPS }));
      hand.drop(snapTo, { stops: { x: STOPS }, ...CALM });
      return page; // known before the strip gets there
    },
    turnPage: (by) => {
      page = clamp(page + by, 0, STOPS.length - 1);
      strip.run(springTo, { to: { x: STOPS[page] }, ...CALM }, { lane: hand.lane });
      return page;
    },
  };
}

export default (scene) => ({ ...photo(scene), ...carousel(scene) });
```

On the page, `drag` turns fingers, mouse and pen into those inputs, and buttons do the same for a keyboard:

```js main.js
import { createEngine } from "gerak";
import { createDomWriter, createFrameClock, drag, obeyReducedMotion } from "gerak/dom";
import motion from "./motion.js";

const byId = (id) => document.getElementById(id);
const engine = createEngine({ clock: createFrameClock(), writer: createDomWriter() });
obeyReducedMotion(engine);
const move = motion({ engine, node: byId });

// A finger rests on the photo to pick it up; a swipe over it still scrolls the page.
drag(byId("photo"), { grab: move.grabPhoto, move: move.movePhoto, drop: move.dropPhoto });

const show = (page) => (byId("page").textContent = `${page + 1} of 3`);
const strip = { grab: move.grabStrip, move: move.moveStrip, drop: () => show(move.dropStrip()) };
drag(byId("strip"), strip, { axis: "x" }); // a swipe sideways picks up at once, one up or down scrolls
byId("back").addEventListener("click", () => show(move.turnPage(-1)));
byId("next").addEventListener("click", () => show(move.turnPage(1)));
```

```html index.html
<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>By hand</title>
    <style>
      #photo { width: 120px; height: 120px; margin: 180px auto; background: tomato; }
      #view { width: 240px; margin: auto; overflow: hidden; }
      #strip { display: flex; width: 720px; }
      #strip > div { width: 240px; height: 140px; background: gold; }
      #strip > div:nth-child(2) { background: skyblue; }
      #strip > div:nth-child(3) { background: plum; }
      #photo, #strip { will-change: transform; }
    </style>
    <script type="importmap">
      { "imports": {
        "gerak": "./node_modules/gerak/dist/gerak.browser.js",
        "gerak/dom": "./node_modules/gerak/dist/gerak.browser.js",
        "gerak/moves": "./node_modules/gerak/dist/gerak.browser.js"
      } }
    </script>
  </head>
  <body>
    <div id="photo"></div>
    <div id="view"><div id="strip"><div></div><div></div><div></div></div></div>
    <button id="back">Back</button> <output id="page">1 of 3</output> <button id="next">Next</button>
    <script type="module" src="./main.js"></script>
  </body>
</html>
```

The module's check throws in one `gesture`, so that the throw keeps its speed in every pass:

```json script.json
{
  "reduced": true,
  "bursts": [
    [
      { "gesture": [
        { "call": "grabPhoto" },
        { "sweep": "movePhoto", "from": 0, "to": 90, "ms": 160, "args": [0] },
        { "call": "dropPhoto" }
      ] },
      { "probe": "thrown", "after": 1200 }
    ],
    [
      { "gesture": [
        { "call": "grabStrip" },
        { "sweep": "moveStrip", "from": 0, "to": -100, "ms": 160 },
        { "call": "dropStrip" }
      ] },
      { "call": "turnPage", "args": [-1], "after": 150 }
    ]
  ]
}
```

The page's check uses a finger, since a finger is what goes wrong:

```json page.json
{
  "follow": ["photo", "strip"],
  "bursts": [
    [{ "drag": "#photo", "by": [90, 20], "ms": 160, "hold": 300, "pointer": "touch" }, { "frame": "thrown", "after": 900 }],
    [{ "drag": "#view", "by": [-100, 6], "ms": 160, "pointer": "touch" }, { "click": "#next", "after": 200 }],
    [{ "frame": "last page" }]
  ]
}
```

## How the pieces go together

- **Write no velocity.** The hand leaves its speed in the element, and the next move starts at that speed.
- **Catch it any time.** `hand.grab()` takes the element from where it shows, so a thrown card can be caught; stop nothing first.
- **Move it on in the hand's lane.** After a drop into a move the element stays there, so a button's run takes
  `{ lane: hand.lane }`, as `turnPage` does. A run in another lane adds to the throw or stays hidden under it.
- **On a list that scrolls,** give `drag` an `axis` across the scroll, or nothing, so that a finger rests to pick up. `hold: 0`
  takes every swipe away from the page.
- **Give each drag a button or a key** that does the same, with the same move and the same stops.
