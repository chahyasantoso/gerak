# For visitors who asked for less motion

Read this when a page is for the public, which is nearly always: movement makes some people ill, and they tell their device so.
engine.md "Reduced motion" has the rules.

## One line, and nothing else to write twice

```js
import { obeyReducedMotion } from "gerak/dom";
obeyReducedMotion(engine); // before the first run
```

From then on a run shows its end at once, one that never ends holds still, and things still fade. What the visitor moves (a drag,
the scroll) goes on. So write no second version of the motion, pass no flag around, and set no shorter times.

## What is left to you

| The page has | Do |
| --- | --- |
| A move of your own that reads another element and also moves by itself | ask `world.reduced` in it, as `beside` does below |
| Motion that says something words do not, such as "still busy" | run it with `{ reduced: "play" }`, and keep it small |
| A video that plays by itself, a smooth scroll to a place | `reducedMotion()` from `gerak/dom`, asked at that moment |
| Motion made by CSS | `@media (prefers-reduced-motion: reduce)` in the CSS |
| A switch on the page itself | `engine.reduceMotion(on)`; `engine.motionReduced()` is what it shows at first |

```js motion.js
import { oscillate, springTo } from "gerak/moves";

/** Stays beside `target` and bobs, or only stays beside it when the visitor asked for less motion. */
function beside(t, start, { target, bob }, world) {
  const { x, y } = world.poseOf(target, start.at + t);
  return { x: x + 90, y: y + (world.reduced ? 0 : bob * Math.sin(t / 400)) };
}

export default function motion({ engine, node }) {
  const card = engine.element(node("card"), { x: 0, y: 0 });
  const note = engine.element(node("note"), { x: 90, y: 0 });
  note.run(beside, { target: card, bob: 6 });
  const busy = engine.element(node("busy"), { scale: 1 });
  busy.lane("beat", { mode: "add" });
  return {
    goTo: (x) => card.run(springTo, { to: { x } }),
    wait: () => busy.run(oscillate, { by: { scale: 0.08 }, ms: 900 }, { lane: "beat", reduced: "play" }),
    done: () => busy.release("beat", { ms: 200 }),
  };
}
```

## Prove it

`"reduced": true` plays the module once more as such a visitor and names what still moves by itself, but for fades and what asked
to `"play"`:

```json script.json
{
  "reduced": true,
  "settle": 1500,
  "bursts": [
    [{ "call": "goTo", "args": [200] }, { "call": "goTo", "args": [0], "after": 150 }],
    [{ "call": "wait" }, { "call": "done", "after": 1000 }]
  ]
}
```

For the page: `npx gerak check . index.html page.json --reduced`. A "travels" finding there and none in the module means that the
page never called `obeyReducedMotion`, or that something other than the engine moves the node.
