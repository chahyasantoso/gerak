# Particles on a canvas

Read this for many small things drawn on one canvas: sparks, confetti, rain, trails, a drifting field, a burst that
answers a click. Look each export up with `npx gerak docs <name>`; this page says which one a need calls for and how
they combine. The engine.md section "Particles" has the rules.

## What the need calls for

| Need | Use |
| --- | --- |
| Draw objects the app keeps (`{ hue }`, a class instance) on a canvas | `createCanvasWriter`, whose draw function paints one particle at the origin |
| One particle | `engine.element(particle, rest)`: an object, not a DOM node, with a string name field if a check should follow it |
| A burst that leaves and is gone | an element per piece, then `remove(throwOut, params)`: it flies off, fades and is taken out |
| Each piece different but the same every run | `seeded` for the numbers, passed into the move's params |
| Pieces that start one after another | `stagger` for the offsets, each run started at its own time |
| A particle that drifts where it is born | `oscillate`, or `loop(move, { ms })` around a move that returns a pose for the whole of its ms |
| A trail | `follow` run on the trailing particle, with the leader's element as its target |
| DOM elements and particles in one engine | `routeWriters(isDomNode, createDomWriter(), writer)` with the canvas writer as the other arm |
| A side effect with no pose (a counter, a glow drawn under everything) | `engine.watch(signal, fn)`, never a particle whose draw function runs it |

## How the pieces go together

- **A particle is an element.** Make one per piece and `remove` it when it is done; the cost is only the elements
  that change, so a page spawning a thousand a second keeps its frames. In a module the node is `node(name, props)`;
  in a page it is any object with a name.
- **Create the `seeded` generator once**, outside the click handler: a new one per burst draws the same numbers, so
  every burst is identical. Take the numbers outside the move and pass them in; a move that draws its own random
  numbers cannot be replayed or sought, and `npx gerak check` reports it.
- **Pose keys beyond the transform** (a radius, a hue) reach the draw function as they are, so an ease or
  `keyframes` can run them like a position. Put their rest values in the element's rest pose.
- **Draw order, opacity 0, the bitmap's pixel ratio and `writer.redraw()` after a resize** are in engine.md
  "Particles".
- **A frame is drawn only when something was written,** so an idle page costs nothing. A thing that must draw every
  frame regardless is `engine.watch` on `engine.time()` whose function calls `writer.redraw()`.

## When a particle is the wrong tool

- **Collisions and contact** (pieces resting on each other, deflecting off rocks) are not covered: engine.md
  "Moves" says why and what to bake instead.
- **A handful of large, styled elements** are DOM elements with `createDomWriter`, not particles. The canvas is for
  quantity.
- **Letters and words** are `splitText` spans offset with `stagger`; that is the text path, not particles.
