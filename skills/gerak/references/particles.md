# Particles on a canvas

Read this for many small things drawn on one canvas: sparks, confetti, rain, trails, a drifting field, a burst that
answers a click. Look each export up with `npx gerak docs <name>`; this page says which one a need calls for and how
they combine.

## What the need calls for

| Need | Use |
| --- | --- |
| Draw objects the app keeps (`{ hue }`, a class instance) on a canvas | `createCanvasWriter`, whose draw function paints one particle at the origin |
| One particle | `engine.element(particle, rest)`: an object, not a DOM node, with a string name field if a check should follow it |
| A burst that leaves and is gone | an element per piece, then `remove(throwOut, params)`: it flies off, fades and is taken out |
| Each piece different but the same every run | `seeded(seed)` for the numbers, passed into the params |
| Pieces that start one after another | `stagger` for the offsets, each run started at its own time |
| A particle that rests where it is born, then drifts | `oscillate`, or `loop` around a move that ends |
| A trail that follows another particle | `follow` on the leader's element |
| DOM elements and particles in one engine | `routeWriters(isDomNode, createDomWriter(), canvasWriter)` |
| A side effect with no pose (a counter, a glow drawn under everything) | `engine.watch(signal, fn)`, never a particle whose draw function runs it |

## How the pieces go together

- **A particle is an element.** Make one per piece and `remove` it when it is done; the cost is only the elements
  that change, so a page spawning a thousand a second keeps its frames. A burst is a loop that makes the pieces,
  each with its own params drawn from one `seeded` generator and its own run:

  ```js
  const random = seeded(7);
  for (let i = 0; i < 24; i += 1) {
    const spark = engine.element({ name: `spark${i}`, hue: 30 }, { x: origin.x, y: origin.y, scale: 1 });
    spark.remove(throwOut, { vx: (random() - 0.5) * 600, vy: -200 - random() * 400, ms: 700 });
  }
  ```

- **Reproducible, not random.** A move that draws its own random numbers cannot be replayed or sought, and `npx gerak check`
  reports it. Take the numbers from `seeded` outside the move and pass them in, so one seed draws one burst at any
  frame rate.
- **Pose keys beyond the transform.** Keys such as radius or hue that a move returns reach the draw function in the pose as
  they are, so an easing or `keyframes` can run a colour or a size like a position. Put the rest values in the
  element's rest pose.
- **Layering.** Particles draw in ascending `z`, ties in the order they were first written; give `z` in the rest pose
  when one kind must sit above another. A particle at opacity 0 is not drawn.
- **The canvas bitmap.** The writer reads the drawing scale from `canvas.width / canvas.clientWidth` at every draw, so
  size the bitmap for the device pixel ratio and the drawing stays sharp. Resizing clears the canvas: call
  `redraw()` on the writer afterwards. DOM writes never redraw a canvas.
- **A frame gets drawn only when something was written.** An idle page costs nothing. A thing that must draw each
  frame regardless (a clock-driven glow) is `engine.watch` on `engine.time()` plus a `redraw()`.

## When a particle is the wrong tool

- **Collisions and contact** (pieces resting on each other, deflecting off rocks) are not covered: a step that carries
  state from frame to frame would break seek and replay. A bounce off a flat floor is a move that computes each
  landing from its start; a real collision is simulated ahead of time into `keyframes` stops or a `path`.
- **A handful of large, styled elements** are DOM elements with `createDomWriter`, not particles. The canvas is for
  quantity.
- **Letters and words** are `splitText` spans, offset with `stagger`; that is the text path, not particles.
