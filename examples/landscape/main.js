import { createEngine } from "gerak";
import { createDomWriter, createFrameClock } from "gerak/dom";
import { ease, mix, seeded, spring, springMemory, springTo } from "gerak/moves";

const SVG_NS = "http://www.w3.org/2000/svg";
const LOOP_MS = 12000;
const TAU = Math.PI * 2;
const clock = createFrameClock();
const engine = createEngine({ clock, writer: createDomWriter() });

function svgEl(tag, attrs = {}) {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
  return el;
}

function pick(rand, arr) {
  return arr[Math.floor(rand() * arr.length)];
}

/** Deterministic 1D fractal ridge heights using midpoint displacement. */
function buildRidgePoints(seed, baseY, amplitude, segments, biasRight = 0) {
  const rand = seeded(seed);
  const pts = new Array(segments + 1).fill(0);
  pts[0] = baseY + (rand() - 0.5) * amplitude * 0.6;
  pts[segments] = baseY + biasRight + (rand() - 0.5) * amplitude * 0.6;

  let step = segments;
  let disp = amplitude;
  while (step > 1) {
    const half = step >> 1;
    for (let i = 0; i < segments; i += step) {
      const mid = (pts[i] + pts[i + step]) * 0.5;
      pts[i + half] = mid + (rand() - 0.5) * disp;
    }
    step = half;
    disp *= 0.56;
  }
  return pts;
}

function ridgePath(pts, width, bottomY) {
  const stepX = width / (pts.length - 1);
  let d = `M 0 ${bottomY} L 0 ${pts[0].toFixed(1)}`;
  for (let i = 1; i < pts.length; i++) {
    d += ` L ${(i * stepX).toFixed(1)} ${pts[i].toFixed(1)}`;
  }
  return `${d} L ${width} ${bottomY} Z`;
}

// Pure moves — all periods divide LOOP_MS (12000 ms) so t=0 and t=LOOP_MS match exactly.
const twinkle = (t, _s, { base, amp, period, phase }) => ({
  opacity: base + amp * Math.sin((t / period) * TAU + phase),
});

const cloudLoop = (t, _s, { baseX, span, cycles, ampY, periodY, phase }) => {
  const u = ((t / LOOP_MS) * cycles) % 1;
  const x = ((baseX + u * span + span) % span) - 280 - baseX;
  return {
    x,
    y: ampY * Math.sin((t / periodY) * TAU + phase),
  };
};

const mistSway = (t, _s, { ampX, ampY, phase }) => ({
  x: ampX * Math.sin((t / LOOP_MS) * TAU + phase),
  y: ampY * Math.cos((t / 6000) * TAU + phase),
});

const sway = (t, _s, { amp, period, phase }) => ({
  rotate: amp * Math.sin((t / period) * TAU + phase),
});

const shimmer = (t, _s, { ampX, baseOpacity, period, phase }) => ({
  x: ampX * Math.sin((t / period) * TAU + phase),
  opacity: baseOpacity + 0.28 * Math.sin((t / period) * TAU + phase + 1.1),
});

const sunPulse = (t) => ({
  y: 4 * Math.sin((t / 6000) * TAU),
  scale: 1 + 0.015 * Math.sin((t / 4000) * TAU),
});

const birdLoop = (t, _s, { baseX, span, ampY, flapPeriod, phase }) => {
  const u = (t / LOOP_MS) % 1;
  const x = ((baseX + u * span) % span) - baseX - 180;
  return {
    x,
    y: ampY * Math.sin((t / 6000) * TAU + phase),
    scaleY: 0.45 + 0.55 * Math.abs(Math.sin((t / flapPeriod) * Math.PI + phase)),
  };
};

const petalLoop = (
  t,
  _s,
  { baseX, baseY, spanX, spanY, cyclesX, cyclesY, ampX, period, spinDeg, phase },
) => {
  const ux = ((t / LOOP_MS) * cyclesX) % 1;
  const uy = ((t / LOOP_MS) * cyclesY) % 1;
  const x =
    ((baseX + ux * spanX) % spanX) - 60 - baseX + ampX * Math.sin((t / period) * TAU + phase);
  const y = ((baseY + uy * spanY) % spanY) - 40 - baseY;
  return {
    x,
    y,
    rotate: (t / LOOP_MS) * spinDeg,
  };
};

const bikeCruise = (t, _s, { span }) => {
  const u = (t / LOOP_MS) % 1;
  return {
    x: u * span,
    y: 1.4 * Math.sin((t / 500) * TAU),
    rotate: 0.8 * Math.sin((t / 1000) * TAU),
  };
};

const spinLoop = (t, _s, { turns }) => ({
  rotate: (t / LOOP_MS) * turns * 360,
});

const waterRing = (t, start, { maxScale, ms }) => {
  if (t > ms) return null;
  const u = ease.quadOut(t / ms);
  return {
    scale: mix(start.pose.scale, maxScale, u),
    opacity: 0.85 * (1 - u),
  };
};

/** Adds velocity to an `add` lane and always springs back to 0, even on rapid re-clicks. */
const impulse = (t, start, { speed, stiffness = 120, damping = 10 }) => {
  const opts = { stiffness, damping };
  const end = springMemory(opts, 1e-4) * 1000;
  if (t >= end + 1) return null;
  if (t >= end) {
    const rest = {};
    for (const k of Object.keys(speed)) rest[k] = 0;
    return rest;
  }
  const pose = {};
  for (const [k, added] of Object.entries(speed)) {
    pose[k] = spring(start.pose[k] ?? 0, (start.speed[k] ?? 0) + added, t / 1000, opts).offset;
  }
  return pose;
};

// 1. Stars
function buildStars() {
  const container = document.getElementById("stars");
  const rand = seeded(101);
  const periods = [2000, 3000, 4000, 6000];
  for (let i = 0; i < 60; i++) {
    const node = document.createElement("div");
    node.className = "star";
    const size = mix(1, 2.6, rand());
    node.style.left = `${(rand() * 1280).toFixed(1)}px`;
    node.style.top = `${(rand() * 240).toFixed(1)}px`;
    node.style.width = `${size.toFixed(1)}px`;
    node.style.height = `${size.toFixed(1)}px`;
    container.append(node);

    const base = mix(0.2, 0.72, rand());
    const el = engine.element(node, { opacity: base });
    el.run(twinkle, {
      base,
      amp: mix(0.12, 0.25, rand()),
      period: pick(rand, periods),
      phase: rand() * TAU,
    });
  }
}

// 2. Sun & Lake Glow
const sunEl = engine.element(document.getElementById("sun"), { y: 0, scale: 1 });
sunEl.run(sunPulse, {});

const glowEl = engine.element(document.getElementById("lake-glow"), { scaleX: 1, opacity: 0.9 });
glowEl.run(
  (t) => ({
    scaleX: 1 + 0.06 * Math.sin((t / 3000) * TAU),
    opacity: 0.8 + 0.12 * Math.sin((t / 2400) * TAU),
  }),
  {},
);

// 3. Clouds
function buildCloud(container, seed, y, scale, cycles, color, opacity) {
  const rand = seeded(seed);
  const svg = svgEl("svg", { width: 260, height: 90, viewBox: "0 0 260 90" });
  const g = svgEl("g", { fill: color });
  for (let i = 0; i < 5; i++) {
    const cx = 45 + i * 38 + (rand() - 0.5) * 14;
    const cy = 54 - Math.sin((i / 4) * Math.PI) * 18 + (rand() - 0.5) * 8;
    g.append(svgEl("ellipse", { cx, cy, rx: mix(26, 46, rand()), ry: mix(14, 26, rand()) }));
  }
  svg.append(g);
  svg.className.baseVal = "cloud";
  const baseX = Math.round(rand() * 1200);
  svg.style.left = `${baseX}px`;
  svg.style.top = `${y.toFixed(0)}px`;
  container.append(svg);

  const el = engine.element(svg, { x: 0, y: 0, scale, opacity });
  el.run(cloudLoop, {
    baseX,
    span: 1600,
    cycles,
    ampY: mix(2, 5, rand()),
    periodY: pick(rand, [4000, 6000]),
    phase: rand() * TAU,
  });
}

// 4. Shanshui / Fuji Mountains + Mist
const parallaxLayers = [];
function buildMountains() {
  const container = document.getElementById("mountains");
  const layers = [
    { seed: 12, baseY: 335, amp: 185, segs: 64, top: "#5b3a66", bot: "#3d294d", depth: 0.14 },
    { seed: 25, baseY: 385, amp: 155, segs: 64, top: "#422b52", bot: "#2a1e3c", depth: 0.28 },
    { seed: 39, baseY: 435, amp: 120, segs: 64, top: "#2c1f3d", bot: "#1b162d", depth: 0.48 },
    { seed: 51, baseY: 482, amp: 70, segs: 64, top: "#1b162b", bot: "#100f1f", depth: 0.72 },
  ];

  layers.forEach((cfg, idx) => {
    const svg = svgEl("svg", {
      class: "ridge",
      viewBox: "0 0 1440 720",
      preserveAspectRatio: "none",
    });
    const defs = svgEl("defs");
    const grad = svgEl("linearGradient", {
      id: `ridge-g-${idx}`,
      x1: "0",
      y1: "0",
      x2: "0",
      y2: "1",
    });
    grad.append(svgEl("stop", { offset: "0%", "stop-color": cfg.top }));
    grad.append(svgEl("stop", { offset: "100%", "stop-color": cfg.bot }));
    defs.append(grad);
    svg.append(defs);

    const pts = buildRidgePoints(cfg.seed, cfg.baseY, cfg.amp, cfg.segs, idx === 0 ? -40 : 18);
    if (idx === 0) {
      const mid = Math.floor(pts.length * 0.44);
      for (let k = -6; k <= 6; k++) {
        pts[mid + k] = Math.min(pts[mid + k], 215 + Math.abs(k) * 18);
      }
    }
    svg.append(svgEl("path", { d: ridgePath(pts, 1440, 540), fill: `url(#ridge-g-${idx})` }));
    container.append(svg);

    const el = engine.element(svg, { x: 0, y: 0 });
    parallaxLayers.push({ el, depth: cfg.depth });

    if (idx === 1 || idx === 2) {
      const mist = document.createElement("div");
      mist.className = "mist";
      mist.style.top = `${cfg.baseY + 28}px`;
      container.append(mist);
      const mistEl = engine.element(mist, { x: 0, y: 0, opacity: 0.75 });
      mistEl.run(mistSway, { ampX: idx === 1 ? 32 : -36, ampY: 3, phase: idx });
      parallaxLayers.push({ el: mistEl, depth: cfg.depth + 0.08 });
    }
  });
}

// 5. Pagoda & Torii Gate
function buildLandmarks() {
  const container = document.getElementById("landmarks");
  const svg = svgEl("svg", { width: 1280, height: 720, viewBox: "0 0 1280 720" });

  const pag = svgEl("g", { transform: "translate(1040, 312)", fill: "#141224" });
  pag.append(svgEl("rect", { x: 37, y: 0, width: 4, height: 34 }));
  pag.append(svgEl("circle", { cx: 39, cy: 6, r: 3 }));
  for (let s = 0; s < 5; s++) {
    const y = 32 + s * 28;
    const w = 44 + s * 8;
    const x = 39 - w * 0.5;
    pag.append(
      svgEl("path", {
        d: `M ${x - 10} ${y + 10} Q ${x + w * 0.25} ${y + 6} ${x + w * 0.5} ${y} Q ${x + w * 0.75} ${y + 6} ${x + w + 10} ${y + 10} L ${x + w + 2} ${y + 16} L ${x - 2} ${y + 16} Z`,
      }),
    );
    pag.append(svgEl("rect", { x: x + 6, y: y + 16, width: w - 12, height: 14 }));
  }
  pag.append(svgEl("path", { d: "M -30 180 Q 40 164 115 178 L 130 228 L -40 228 Z" }));
  svg.append(pag);

  const torii = svgEl("g", { transform: "translate(230, 468)" });
  const red = "#a82d2d";
  torii.append(svgEl("path", { d: "M 0 6 Q 48 13 96 6 L 92 14 Q 48 19 4 14 Z", fill: "#281524" }));
  torii.append(svgEl("path", { d: "M 4 12 Q 48 18 92 12 L 90 19 Q 48 24 6 19 Z", fill: red }));
  torii.append(svgEl("rect", { x: 10, y: 27, width: 76, height: 6, fill: red }));
  torii.append(svgEl("rect", { x: 20, y: 18, width: 8, height: 58, fill: red }));
  torii.append(svgEl("rect", { x: 68, y: 18, width: 8, height: 58, fill: red }));
  torii.append(svgEl("rect", { x: 45, y: 18, width: 6, height: 11, fill: "#1a1426" }));
  svg.append(torii);

  container.append(svg);
  const el = engine.element(svg, { x: 0, y: 0 });
  parallaxLayers.push({ el, depth: 0.62 });

  const refl = svgEl("svg", { width: 140, height: 80, viewBox: "0 0 140 80" });
  refl.style.position = "absolute";
  refl.style.left = "208px";
  refl.style.top = "16px";
  const rg = svgEl("g", { fill: "rgba(180, 52, 52, 0.35)" });
  rg.append(svgEl("rect", { x: 42, y: 0, width: 8, height: 54 }));
  rg.append(svgEl("rect", { x: 90, y: 0, width: 8, height: 54 }));
  rg.append(svgEl("rect", { x: 32, y: 40, width: 76, height: 6 }));
  refl.append(rg);
  document.getElementById("lake-reflections").append(refl);
  const reflEl = engine.element(refl, { x: 0, opacity: 0.7 });
  reflEl.run(shimmer, { ampX: 4, baseOpacity: 0.55, period: 2400, phase: 0.5 });
}

// 6. Lake Ripples
function buildRipples() {
  const container = document.getElementById("ripples");
  const rand = seeded(303);
  const periods = [2000, 2400, 3000, 4000];
  for (let i = 0; i < 40; i++) {
    const node = document.createElement("div");
    node.className = "ripple";
    const t = rand();
    const y = mix(8, 175, t * t);
    const width = mix(24, 150, t);
    const spread = mix(55, 240, t);
    const x = 740 + (rand() - 0.5) * spread * 2 - width * 0.5;
    node.style.left = `${x.toFixed(1)}px`;
    node.style.top = `${y.toFixed(1)}px`;
    node.style.width = `${width.toFixed(1)}px`;
    container.append(node);

    const baseOpacity = mix(0.25, 0.7, 1 - t * 0.5);
    const el = engine.element(node, { x: 0, opacity: baseOpacity });
    el.run(shimmer, {
      ampX: mix(4, 14, rand()),
      baseOpacity,
      period: pick(rand, periods),
      phase: rand() * TAU,
    });
  }
}

// 7. Bamboo Grove
const bambooEls = [];
function buildBamboo() {
  const container = document.getElementById("shore");
  const rand = seeded(404);
  const periods = [3000, 4000];
  const xs = [28, 46, 62, 85, 108, 1170, 1192, 1216, 1238, 1258];
  for (const x of xs) {
    const h = mix(170, 290, rand());
    const svg = svgEl("svg", { class: "bamboo", width: 70, height: h, viewBox: `0 0 70 ${h}` });
    const lean = (rand() - 0.5) * 14;
    svg.append(
      svgEl("path", {
        d: `M 35 ${h} Q ${35 + lean * 0.5} ${h * 0.5} ${35 + lean} 0`,
        fill: "none",
        stroke: "#0c0d1b",
        "stroke-width": mix(4, 7, rand()),
      }),
    );
    for (let k = 0; k < 5; k++) {
      const ly = mix(24, h * 0.65, rand());
      const lx = 35 + lean * (1 - ly / h);
      const dir = rand() > 0.5 ? 1 : -1;
      svg.append(
        svgEl("path", {
          d: `M ${lx} ${ly} Q ${lx + dir * 18} ${ly - 8} ${lx + dir * 28} ${ly + 4} Q ${lx + dir * 14} ${ly + 6} ${lx} ${ly}`,
          fill: "#0c0d1b",
        }),
      );
    }
    svg.style.left = `${(x - 35).toFixed(1)}px`;
    svg.style.top = `${(548 - h).toFixed(1)}px`;
    container.append(svg);

    const el = engine.element(svg, { rotate: 0 });
    el.lane("gust", { mode: "add" });
    el.run(sway, { amp: mix(1.4, 3.2, rand()), period: pick(rand, periods), phase: x * 0.01 });
    bambooEls.push({ el, x });
  }
}

// 8. Pelican on a Bicycle (loops seamlessly across 12s)
let bikeRootEl;
function buildPelicanOnBike() {
  const layer = document.getElementById("pelican-layer");
  const root = document.createElement("div");
  root.className = "bike-root";

  const makeWheel = (cls) => {
    const svg = svgEl("svg", { class: `wheel ${cls}`, viewBox: "0 0 42 42" });
    svg.append(
      svgEl("circle", {
        cx: 21,
        cy: 21,
        r: 18,
        fill: "none",
        stroke: "#181529",
        "stroke-width": 3.5,
      }),
    );
    svg.append(svgEl("circle", { cx: 21, cy: 21, r: 3, fill: "#e8a33d" }));
    for (let a = 0; a < 180; a += 45) {
      const rad = (a * Math.PI) / 180;
      const dx = Math.cos(rad) * 16;
      const dy = Math.sin(rad) * 16;
      svg.append(
        svgEl("line", {
          x1: 21 - dx,
          y1: 21 - dy,
          x2: 21 + dx,
          y2: 21 + dy,
          stroke: "rgba(255, 224, 178, 0.55)",
          "stroke-width": 1.2,
        }),
      );
    }
    return svg;
  };

  const wheelBack = makeWheel("wheel-back");
  const wheelFront = makeWheel("wheel-front");

  const crank = svgEl("svg", { class: "crank", viewBox: "0 0 20 20" });
  crank.append(
    svgEl("line", { x1: 10, y1: 2, x2: 10, y2: 18, stroke: "#f0b65a", "stroke-width": 2.4 }),
  );
  crank.append(svgEl("circle", { cx: 10, cy: 10, r: 3, fill: "#181529" }));

  const body = svgEl("svg", { class: "pelican-body", viewBox: "0 0 130 105" });
  body.append(
    svgEl("path", {
      d: "M 35 77 L 56 77 L 76 52 L 50 52 Z M 76 52 L 99 77 M 76 52 L 73 43 L 82 42 M 50 52 L 47 44",
      fill: "none",
      stroke: "#d94b38",
      "stroke-width": 3,
      "stroke-linecap": "round",
      "stroke-linejoin": "round",
    }),
  );
  body.append(
    svgEl("path", {
      d: "M 51 54 L 56 72",
      stroke: "#f09a3e",
      "stroke-width": 3,
      "stroke-linecap": "round",
    }),
  );
  body.append(
    svgEl("ellipse", {
      cx: 52,
      cy: 42,
      rx: 16,
      ry: 12,
      fill: "#fdf6e9",
      transform: "rotate(-18 52 42)",
    }),
  );
  body.append(
    svgEl("ellipse", {
      cx: 49,
      cy: 42,
      rx: 10,
      ry: 6,
      fill: "#e6dbc8",
      transform: "rotate(-15 49 42)",
    }),
  );
  body.append(
    svgEl("path", {
      d: "M 54 38 Q 68 42 78 44",
      fill: "none",
      stroke: "#fdf6e9",
      "stroke-width": 4.5,
      "stroke-linecap": "round",
    }),
  );
  body.append(
    svgEl("path", {
      d: "M 61 36 Q 66 24 63 17",
      fill: "none",
      stroke: "#fdf6e9",
      "stroke-width": 7,
      "stroke-linecap": "round",
    }),
  );
  body.append(svgEl("circle", { cx: 63, cy: 16, r: 6.5, fill: "#fdf6e9" }));
  body.append(svgEl("path", { d: "M 68 15 L 96 19 L 68 20 Z", fill: "#f2a93b" }));
  body.append(svgEl("path", { d: "M 68 19 Q 81 30 94 19 Z", fill: "#e37e2b" }));
  body.append(svgEl("circle", { cx: 65, cy: 14.5, r: 1.3, fill: "#141224" }));
  body.append(
    svgEl("path", {
      d: "M 48 13 L 63 3 L 78 13 Z",
      fill: "#d9b36c",
      stroke: "#8a622a",
      "stroke-width": 1.2,
    }),
  );

  root.append(wheelBack, wheelFront, crank, body);
  layer.append(root);

  bikeRootEl = engine.element(root, { x: 0, y: 0, rotate: 0 });
  bikeRootEl.lane("gust", { mode: "add" });
  bikeRootEl.run(bikeCruise, { span: 1580 });

  engine.element(wheelBack, { rotate: 0 }).run(spinLoop, { turns: 8 });
  engine.element(wheelFront, { rotate: 0 }).run(spinLoop, { turns: 8 });
  engine.element(crank, { rotate: 0 }).run(spinLoop, { turns: 6 });
  engine.element(body, { y: 0, rotate: 0 }).run(
    (t) => ({
      y: 1.5 * Math.sin((t / 500) * TAU),
      rotate: 1.8 * Math.sin((t / 1000) * TAU),
    }),
    {},
  );
}

// 9. Birds, Sakura Petals, and Paper Lanterns
const birdEls = [];
function buildBirds() {
  const container = document.getElementById("birds");
  const rand = seeded(505);
  for (let i = 0; i < 6; i++) {
    const svg = svgEl("svg", { class: "bird", width: 28, height: 14, viewBox: "0 0 28 14" });
    svg.append(
      svgEl("path", {
        d: "M 1 11 Q 8 2 14 9 Q 20 2 27 11",
        fill: "none",
        stroke: "#1d1834",
        "stroke-width": 2.2,
        "stroke-linecap": "round",
      }),
    );
    const baseX = Math.round(200 + i * 28 + (rand() - 0.5) * 12);
    svg.style.left = `${baseX}px`;
    svg.style.top = `${(185 + Math.abs(i - 2.5) * 14).toFixed(0)}px`;
    container.append(svg);

    const el = engine.element(svg, { x: 0, y: 0, scaleY: 1, scale: mix(0.65, 1.05, 1 - i * 0.08) });
    el.lane("gust", { mode: "add" });
    el.run(birdLoop, {
      baseX,
      span: 1640,
      ampY: mix(8, 15, rand()),
      flapPeriod: 500,
      phase: rand() * TAU,
    });
    birdEls.push(el);
  }
}

function buildPetals() {
  const container = document.getElementById("petals");
  const rand = seeded(606);
  const periods = [3000, 4000, 6000];
  for (let i = 0; i < 28; i++) {
    const svg = svgEl("svg", { class: "petal", width: 12, height: 10, viewBox: "0 0 12 10" });
    svg.append(
      svgEl("path", {
        d: "M 6 1 C 10 1 11 6 6 9 C 1 6 2 1 6 1 Z",
        fill: rand() > 0.35 ? "rgba(255, 198, 212, 0.85)" : "rgba(255, 224, 232, 0.75)",
      }),
    );
    const baseX = Math.round(mix(0, 1280, rand()));
    const baseY = Math.round(mix(0, 740, rand()));
    svg.style.left = `${baseX}px`;
    svg.style.top = `${baseY}px`;
    container.append(svg);

    const el = engine.element(svg, { x: 0, y: 0, rotate: 0, scale: mix(0.6, 1.1, rand()) });
    el.run(petalLoop, {
      baseX,
      baseY,
      spanX: 1400,
      spanY: 780,
      cyclesX: 1,
      cyclesY: rand() > 0.5 ? 1 : 2,
      ampX: mix(14, 30, rand()),
      period: pick(rand, periods),
      spinDeg: pick(rand, [-360, 360, 720]),
      phase: rand() * TAU,
    });
  }
}

const lanternEls = [];
function buildLanterns() {
  const container = document.getElementById("lanterns");
  const spots = [
    { x: 96, y: 60, scale: 1.0, period: 3000 },
    { x: 1185, y: 80, scale: 0.92, period: 4000 },
  ];
  spots.forEach((s, idx) => {
    const svg = svgEl("svg", { class: "lantern", width: 40, height: 84, viewBox: "0 0 40 84" });
    svg.append(
      svgEl("line", { x1: 20, y1: 0, x2: 20, y2: 24, stroke: "#181426", "stroke-width": 1.6 }),
    );
    svg.append(svgEl("ellipse", { cx: 20, cy: 44, rx: 14, ry: 20, fill: "#d93a2b" }));
    svg.append(
      svgEl("ellipse", { cx: 20, cy: 44, rx: 9, ry: 15, fill: "rgba(255, 200, 110, 0.45)" }),
    );
    svg.append(svgEl("rect", { x: 13, y: 22, width: 14, height: 4, rx: 1, fill: "#181426" }));
    svg.append(svgEl("rect", { x: 13, y: 62, width: 14, height: 4, rx: 1, fill: "#181426" }));
    svg.append(
      svgEl("line", { x1: 20, y1: 66, x2: 20, y2: 80, stroke: "#d9a34a", "stroke-width": 2 }),
    );
    svg.style.left = `${s.x}px`;
    svg.style.top = `${s.y}px`;
    container.append(svg);

    const el = engine.element(svg, { rotate: 0, scale: s.scale });
    el.lane("gust", { mode: "add" });
    el.run(sway, { amp: 3.5, period: s.period, phase: idx * 1.4 });
    lanternEls.push(el);
  });
}

// Assemble scene
buildStars();
const cloudsBack = document.getElementById("clouds-back");
const cloudsFront = document.getElementById("clouds-front");
buildCloud(cloudsBack, 201, 130, 1.15, 1, "#f5a284", 0.28);
buildCloud(cloudsBack, 202, 190, 0.9, 1, "#ffc096", 0.24);
buildCloud(cloudsFront, 203, 250, 1.35, 1, "#ffd0a0", 0.22);
buildMountains();
buildLandmarks();
buildRipples();
buildBamboo();
buildPelicanOnBike();
buildBirds();
buildPetals();
buildLanterns();

// Pond water rings on click/drag + sky wind gust & pelican wheelie
const lakeEl = document.getElementById("lake");
let draggingPond = false;
let lastRingX = -999;
let lastRingY = -999;

function spawnWaterRing(clientX, clientY) {
  const rect = lakeEl.getBoundingClientRect();
  const y = clientY - rect.top;
  if (y < 14) return;
  const x = clientX - rect.left;
  const dist = Math.hypot(x - lastRingX, y - lastRingY);
  if (dist < 22) return;
  lastRingX = x;
  lastRingY = y;

  const depthScale = mix(0.55, 1.35, Math.min(1, y / rect.height));
  const node = document.createElement("div");
  node.className = "water-ring";
  node.style.left = `${x.toFixed(1)}px`;
  node.style.top = `${y.toFixed(1)}px`;
  lakeEl.append(node);

  const ringEl = engine.element(node, { scale: 0.15 * depthScale, opacity: 0.85 });
  ringEl.remove(waterRing, { maxScale: 1.9 * depthScale, ms: 1050 });
}

window.addEventListener("pointermove", (e) => {
  const nx = (e.clientX / 1280 - 0.5) * 2;
  const ny = (e.clientY / 720 - 0.5) * 2;
  for (const { el, depth } of parallaxLayers) {
    el.run(springTo, {
      to: { x: -nx * 28 * depth, y: -ny * 10 * depth },
      stiffness: 70,
      damping: 18,
    });
  }
  if (draggingPond) spawnWaterRing(e.clientX, e.clientY);
});

window.addEventListener("pointerdown", (e) => {
  const lakeTop = lakeEl.getBoundingClientRect().top;
  if (e.clientY >= lakeTop) {
    draggingPond = true;
    lastRingX = -999;
    lastRingY = -999;
    spawnWaterRing(e.clientX, e.clientY);
    return;
  }

  const now = clock.now();
  for (const { el, x } of bambooEls) {
    el.run(
      impulse,
      { speed: { rotate: 24 }, stiffness: 90, damping: 8 },
      { lane: "gust", at: now + x * 0.25 },
    );
  }
  for (const l of lanternEls) {
    l.run(impulse, { speed: { rotate: 45 }, stiffness: 80, damping: 7 }, { lane: "gust", at: now });
  }
  for (const bird of birdEls) {
    bird.run(
      impulse,
      { speed: { y: -70 }, stiffness: 80, damping: 10 },
      { lane: "gust", at: now + 120 },
    );
  }
  bikeRootEl.run(
    impulse,
    { speed: { y: -150, rotate: -65 }, stiffness: 150, damping: 12 },
    { lane: "gust", at: now },
  );
});

window.addEventListener("pointerup", () => {
  draggingPond = false;
});
