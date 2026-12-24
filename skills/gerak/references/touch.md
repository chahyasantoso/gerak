# Dragging, throwing and snapping

Read this for anything a visitor moves by hand. Look each export up with `npx gerak docs <name>`; engine.md "Dragging" has
the rules.

## What the need calls for

| Need | Use |
| --- | --- |
| Pick something up, move it, let it go back to what it was doing | `createHand(engine, element)` in the module, `drag(node, hand)` on the page |
| Throw it, and let it slide on and stop | `hand.drop(glide, { min, max })` |
| Land on a slot, a page, a sheet's height | `hand.drop(snapTo, { stops })`; `landing` says which one before it gets there |
| A list or sheet that stretches past its end | `band` on the hand |
| A slider, or progress by hand | `drag(node, { grab, move, drop })`, where moving sets an `engine.value` |
| A dial that turns the short way | `springTo` with `wrap: { rotate: 360 }` |
| A pile that others make way for | `engine.group()` with the picked pieces, and `engine.deriveAll` for what makes way |
| Cards that trade places while one is held | each card's slot as a place to spring to in its hand's lane, `hand.drop(springTo, { to: slot })` for the held one; `examples/hands` in gerak's repository |

## How the pieces go together

- **The hand goes in the motion module, `drag` on the page.** The module returns the hand's `grab()`, `move()` and `drop()` as
  inputs, so the motion check can play a throw on numbers, as one `gesture` step (the `gerak-check` skill).
- **Write no velocity.** The hand leaves its speed in the element, and the next move starts at that speed.
- **Catch it any time.** `hand.grab()` takes the element from where it shows, so a thrown card can be caught; stop nothing first.
- **On a list that scrolls,** give `drag` an `axis` across the scroll, or nothing, so that a finger rests to pick up. `hold: 0`
  takes every swipe away from the page.
- **Give each drag a button or a key** that does the same, with the same move and the same stops.
- **Check the page with a finger:** `{ "drag": "#card", "by": [200, 0], "pointer": "touch" }`.
