# Things worked out from other things

Read this when an element's place follows from others: a string between two hands, a label beside a card, a row that makes way
for what is dragged through it, a fan of cards. Look each export up with `npx gerak docs <name>`; engine.md "Values" has the
rules.

## What the need calls for

| Need | Use |
| --- | --- |
| One element worked out from one or more others | `engine.derive(node, inputs, fn)` |
| Many worked out together: the letters of a word, a fan of cards | `engine.deriveAll(nodes, inputs, fn)`, where `fn` runs once a frame and returns all their poses |
| Worked out from things that come and go | `engine.group()` as one of the inputs; `fn` gets its members' poses as a list |
| One that catches up with another and then stays on it | a `follow` run, which also works in a lane beside other motion |
| A number the page measures (a width, a height) | an element that carries it, as one of the inputs |
| Joints of an arm or a leg | `rig` from `gerak/rig` |

## Letters that make way, and a string, whole

gerak's own tests run these files as they stand here.

```js motion.js
import { easeTo, springFeel, springTo } from "gerak/moves";

const LETTERS = [0, 1, 2, 3, 4];
const REACH = 120; // px from a piece at which a letter starts to move aside
const BOUNCY = springFeel(450, 0.3);

/** Where a letter goes whose own place is `home`: aside, for each piece that is near. */
function makeWay(home, pieces) {
  let x = home;
  for (const piece of pieces) {
    const dx = home - piece.x;
    const near = Math.max(0, 1 - Math.hypot(dx, piece.y) / REACH) ** 2;
    x += (dx / Math.hypot(dx, REACH / 4)) * near * piece.scale * REACH; // a piece of scale 0 counts for nothing
  }
  return { x };
}

export default function motion({ engine, node }) {
  const stage = engine.element(node("stage"), { width: 800 }); // what the page measures, as an input
  const pieces = engine.group();
  engine.deriveAll(
    LETTERS.map((i) => node(`letter-${i}`)),
    [stage, pieces],
    ({ width }, all) => LETTERS.map((i) => makeWay((i - 2) * (width / LETTERS.length), all)),
  );

  const kite = engine.element(node("kite"), { x: 200, y: -200 });
  const hand = engine.element(node("hand"), { x: 0, y: 0 });
  // The string: a line 1 px long, from the hand to the kite.
  engine.derive(node("string"), [hand, kite], (from, to) => {
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const rotate = (Math.atan2(dy, dx) * 180) / Math.PI;
    return { x: from.x, y: from.y, rotate, scaleX: Math.hypot(dx, dy) };
  });

  const added = [];
  return {
    resize: (width) => stage.run(springTo, { to: { width } }),
    fly: (x, y) => kite.run(springTo, { to: { x, y } }),
    add: (x, y) => {
      const piece = engine.element(node("piece"), { x, y, scale: 0 });
      piece.run(springTo, { to: { scale: 1 }, ...BOUNCY });
      pieces.join(piece); // long after the letters were made
      added.push(piece);
    },
    send: (i, x, y) => added[i].run(springTo, { to: { x, y } }),
    away: (i) => {
      added[i].run(easeTo, { to: { scale: 0 }, ms: 250 });
      added[i].remove({ at: engine.time().current + 250 }); // and it leaves the group by itself
    },
  };
}
```

```json script.json
{
  "reduced": true,
  "bursts": [
    [{ "call": "add", "args": [-90, 30] }, { "call": "send", "args": [0, 200, -20], "after": 150 }],
    [{ "call": "add", "args": [10, 60] }, { "call": "resize", "args": [600], "after": 100 }],
    [{ "call": "away", "args": [0] }, { "call": "fly", "args": [-150, -260], "after": 60 }]
  ]
}
```

On the page, `node` makes a new node for each `"piece"`, and the measured width comes in from a `ResizeObserver`:

```js
new ResizeObserver(() => word.resize(stage.clientWidth)).observe(stage);
```

## How the pieces go together

- **`fn` reads only the poses it is given.** It runs again only when one of them changed, so a width or a variable read inside
  it goes stale with no error. That is what `stage` is for above.
- **`fn` returns the same keys every time,** and `deriveAll` one pose for each node, in their order.
- **What joins or leaves counts for nothing at that moment,** or everything jumps in one frame: `scale` 0 above, or far away.
  Shrink it with a run and remove it after, as above: an exit holds still with reduced motion and then goes all at once.
- **Its own motion goes in a lane of its own.** A derived element's pose is its main lane; a hover or a wobble on top is a
  lane with mode `add`.
- **It costs nothing at rest,** and neither does the page: a derived element asks for no frames of its own.
- **Remove what is derived before its inputs.** A member of a group is the exception: it leaves by itself.
