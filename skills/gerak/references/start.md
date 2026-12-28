# A page from nothing

Read this when the project has no motion yet, or to see how the pieces of one page fit together. These five files are a whole
page: a card that springs from side to side, lifts under the pointer and fades in. Copy them, then change the motion. gerak's
own tests run them as they stand here.

## The motion, in a module of its own

It knows names and numbers, never the page. What it returns are its inputs: what may happen.

```js motion.js
import { easeTo, springTo } from "gerak/moves";

export default function motion({ engine, node }) {
  const card = engine.element(node("card"), { x: 0, y: 40, opacity: 0 }); // the rest pose, drawn at once
  card.lane("hover", { mode: "add" }); // adds to whatever else moves the card
  card.run(springTo, { to: { y: 0 } });
  card.run(easeTo, { to: { opacity: 1 }, ms: 300 });
  return {
    goTo: (x) => card.run(springTo, { to: { x } }), // called mid-flight, it turns around with no jump
    lift: (on) => {
      const to = on ? { y: -8, scale: 1.04 } : { y: 0, scale: 1 };
      card.run(springTo, { to }, { lane: "hover" });
    },
  };
}
```

## The page

`main.js` has the one engine, its writer, the line for reduced motion, and the events. The import map stands in for a bundler;
with Vite, leave it out.

```html index.html
<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>A card</title>
    <style>
      #card { width: 160px; height: 100px; margin: 40px; background: tomato; will-change: transform; }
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
    <div id="card"></div>
    <button id="left">Left</button>
    <button id="right">Right</button>
    <script type="module" src="./main.js"></script>
  </body>
</html>
```

```js main.js
import { createEngine } from "gerak";
import { createDomWriter, createFrameClock, obeyReducedMotion } from "gerak/dom";
import motion from "./motion.js";

const byId = (id) => document.getElementById(id);
const engine = createEngine({ clock: createFrameClock(), writer: createDomWriter() });
obeyReducedMotion(engine); // before the first run

const card = motion({ engine, node: byId });
byId("left").addEventListener("click", () => card.goTo(0));
byId("right").addEventListener("click", () => card.goTo(200));
byId("card").addEventListener("pointerenter", () => card.lift(true));
byId("card").addEventListener("pointerleave", () => card.lift(false));
```

## The checks

After every change to the motion, `npx gerak check motion.js script.json`, in about a second:

```json script.json
{
  "reduced": true,
  "bursts": [
    [{ "call": "goTo", "args": [200] }, { "call": "goTo", "args": [0], "after": 120 }],
    [
      { "call": "lift", "args": [true] },
      { "call": "goTo", "args": [200], "after": 80 },
      { "probe": "on its way", "after": 100 },
      { "call": "lift", "args": [false], "after": 50 }
    ]
  ]
}
```

Once that is clean, `npx gerak check . index.html page.json --sheet sheet.png`, and look at the sheet:

```json page.json
{
  "follow": ["card"],
  "bursts": [
    [{ "frame": "at rest" }, { "click": "#right" }, { "click": "#left", "after": 120 }],
    [{ "click": "#right" }, { "frame": "on its way", "after": 100 }],
    [{ "hover": "#card" }, { "frame": "lifted", "after": 400 }]
  ]
}
```

A second thing that moves is a second element in the same module, with inputs of its own. Never a second engine.
For a code-split page that loads later writers after first paint, `createWriterRouter` attaches them to the same engine.
