import {
  carry,
  createHand,
  easeTo,
  glide,
  landing,
  oscillate,
  snapTo,
  springFeel,
  springTo,
} from "gerak/moves";

const LETTERS = ["g", "e", "r", "a", "k"];
const CARDS = 5;
const FLAMES = 12;
const NOTCH = 45;
const BOUNCY = springFeel(500, 0.35);
const CALM = springFeel(420, 0.1);

/** Snacks to throw about, and a word that makes way for every one of them. */
function throwing({ engine, node }, stage) {
  const crowd = engine.group();
  const hands = [];
  const size = () => stage.pose();

  /** How far a letter at `home` is pushed aside by the pieces around it. */
  const makeWay = (home, pieces, reach) => {
    const pose = { x: home, y: 0, rotate: 0 };
    for (const { x = 0, y = 0, scale = 0 } of pieces) {
      const dx = home - x;
      const push = Math.max(0, 1 - Math.hypot(dx, y) / reach) ** 2 * scale;
      // Which way: all to one side from far off, and smoothly through none where they meet.
      const near = reach / 4;
      pose.x += (dx / Math.hypot(dx, y, near)) * push * reach * 0.7;
      pose.y -= (y / Math.hypot(dx, y, near)) * push * reach * 0.7;
      pose.rotate += (dx / Math.hypot(dx, near)) * push * 40;
    }
    return pose;
  };
  engine.deriveAll(
    LETTERS.map((letter) => node(`letter-${letter}`)),
    [crowd, stage],
    (pieces, { w, h }) =>
      LETTERS.map((_, i) => makeWay((i - 2) * w * 0.185, pieces, Math.min(w * 0.3, h * 0.5))),
  );

  const add = (x, y) => {
    const piece = engine.element(node("piece"), { x, y, rotate: 0, scale: 0 });
    piece.lane("sway", { mode: "add" });
    piece.run(oscillate, { by: { rotate: 9 }, ms: 2600 + hands.length * 370 }, { lane: "sway" });
    piece.run(springTo, { to: { scale: 1 }, ...BOUNCY });
    const hand = createHand(engine, piece);
    crowd.join(piece);
    hands.push(hand);
    return hands.length - 1;
  };
  /** Slides on as thrown, and springs back from the edges of the stage. */
  const letGo = (i) => {
    const { w, h } = size();
    const x = w / 2 - 44;
    const y = h / 2 - 44;
    hands[i].drop(glide, { min: { x: -x, y: -y }, max: { x, y }, ...BOUNCY });
  };
  return {
    addPiece: add,
    grabPiece: (i) => hands[i].grab(),
    movePiece: (dx, dy, i) => hands[i].move(dx, dy),
    dropPiece: letGo,
  };
}

/** Cards on a strip that lands on the card it was thrown at. */
function swiping({ engine, node }, stage) {
  const strip = engine.element(node("strip"), { x: 0 });
  const gap = () => Math.min(stage.pose().w * 0.74, 330);
  const last = CARDS - 1;
  let at = 0;
  const hand = createHand(engine, strip, {
    axis: "x",
    band: {
      get x() {
        return { min: -last * gap(), max: 0, give: 90 };
      },
    },
  });
  const stops = () => Array.from({ length: CARDS }, (_, i) => -i * gap());
  engine.deriveAll(
    Array.from({ length: CARDS }, (_, i) => node(`card-${i}`)),
    [strip, stage],
    ({ x }, { w }) =>
      Array.from({ length: CARDS }, (_, i) => {
        const step = Math.min(w * 0.74, 330);
        const from = i + x / step;
        const away = Math.min(2, Math.abs(from));
        return {
          x: from * step,
          y: away * 16,
          rotate: from * 4,
          scale: 1 - away * 0.1,
          z: 9 - away,
        };
      }),
  );
  const go = (to) => {
    at = Math.max(0, Math.min(last, to));
    strip.run(springTo, { to: { x: -at * gap() }, ...CALM }, { lane: hand.lane });
    return at;
  };
  return {
    grabStrip: hand.grab,
    moveStrip: (dx) => hand.move(dx, 0),
    dropStrip: () => {
      at = Math.round(-landing(strip.pose().x, hand.speed.x, { stops: stops() }) / gap());
      hand.drop(snapTo, { stops: { x: stops() }, ...CALM });
      return at;
    },
    goCard: go,
    stepCard: (by) => go(at + by),
  };
}

/** Two waves a quarter apart, which mix into a wave of any phase; they grow from none in 300 ms. */
const waves = (t) => {
  const size = Math.min(1, t / 300);
  return { sin: size * Math.sin(t / 70), cos: size * Math.cos(t / 70) };
};

/** A stove's knob, and the fire it turns up. */
function turning({ engine, node }) {
  const knob = engine.element(node("knob"), { rotate: 0 });
  const flicker = engine.element(node("flicker"), { sin: 0, cos: 0 });
  flicker.lane("burning", { mode: "add" });
  let burns = false;
  /** Sets the fire flickering, or lets it die down so that the page can rest. */
  const burn = (on) => {
    if (on === burns) return;
    burns = on;
    if (on) flicker.run(waves, {}, { lane: "burning" });
    else flicker.release("burning", { ms: 600 });
  };
  const heatAt = (rotate) => (1 - Math.cos((rotate * Math.PI) / 180)) / 2;
  engine.deriveAll(
    Array.from({ length: FLAMES }, (_, i) => node(`flame-${i}`)),
    [knob, flicker],
    ({ rotate }, { sin, cos }) =>
      Array.from({ length: FLAMES }, (_, i) => {
        const heat = heatAt(rotate);
        const lick = 1 + 0.2 * (sin * Math.cos(i * 2.4) + cos * Math.sin(i * 2.4));
        return { scaleX: 0.55 + heat * 0.45, scaleY: heat * lick, opacity: Math.min(1, heat * 12) };
      }),
  );
  let turn = engine.value(0);
  const goTo = (rotate, params) => {
    burn(heatAt(rotate) > 0.01);
    knob.run(springTo, { to: { rotate }, ...params });
  };
  return {
    grabKnob: () => {
      turn = engine.value(0);
      burn(true);
      knob.run(carry, { prop: "rotate" }, { time: turn });
    },
    turnKnob: (degrees) => turn.set(degrees),
    dropKnob: () => {
      const lands = landing(knob.pose().rotate, turn.speed, { slowing: 160 });
      goTo(Math.round(lands / NOTCH) * NOTCH, BOUNCY);
    },
    /** Goes to a setting the short way round. */
    setKnob: (degrees) => goTo(degrees, { ...BOUNCY, wrap: { rotate: 360 } }),
  };
}

/** Orders in a queue: the others make room while one is held. */
function queueing({ engine, node }, { rows, rowHeight }) {
  const order = Array.from({ length: rows }, (_, i) => i);
  const slot = (row) => ({ y: order.indexOf(row) * rowHeight });
  const queue = order.map((i) => {
    const row = engine.element(node(`row-${i}`), slot(i));
    return { row, hand: createHand(engine, row, { axis: "y" }) };
  });
  const settle = (except) => {
    queue.forEach(({ row, hand }, i) => {
      if (i !== except) row.run(springTo, { to: slot(i), ...CALM }, { lane: hand.lane });
    });
  };
  const put = (i, to) => {
    const place = Math.max(0, Math.min(rows - 1, to));
    if (order.indexOf(i) === place) return false;
    order.splice(order.indexOf(i), 1);
    order.splice(place, 0, i);
    return true;
  };
  const lift = (i, scale) => {
    queue[i].row.run(easeTo, { to: { scale }, ms: 160 });
  };
  return {
    grabRow: (i) => {
      queue[i].hand.grab();
      lift(i, 1.04);
    },
    moveRow: (dy, i) => {
      const { row, hand } = queue[i];
      hand.move(0, dy);
      if (put(i, Math.round(row.pose().y / rowHeight))) settle(i);
    },
    dropRow: (i) => {
      queue[i].hand.drop(springTo, { to: slot(i), ...CALM });
      lift(i, 1);
      return [...order];
    },
    stepRow: (i, by) => {
      put(i, order.indexOf(i) + by);
      settle();
      return [...order];
    },
  };
}

/** A sheet that opens as far as it is thrown. */
function sheeting({ engine, node }, { sheetOpens }) {
  const sheet = engine.element(node("sheet"), { y: 0 });
  const hand = createHand(engine, sheet, {
    axis: "y",
    band: { y: { min: -sheetOpens, max: 0, give: 50 } },
  });
  const stops = [0, -sheetOpens];
  let open = false;
  const go = (on) => {
    open = on;
    sheet.run(springTo, { to: { y: on ? -sheetOpens : 0 }, ...CALM }, { lane: hand.lane });
    return open;
  };
  return {
    grabSheet: hand.grab,
    moveSheet: (dy) => hand.move(0, dy),
    dropSheet: () => {
      open = landing(sheet.pose().y, hand.speed.y, { stops }) < 0;
      hand.drop(snapTo, { stops: { y: stops }, ...CALM });
      return open;
    },
    openSheet: go,
    toggleSheet: () => go(!open),
  };
}

/** Everything that moves on the page; the page gives sizes in px and turns events into these calls. */
export default function motion(scene) {
  const { engine, node } = scene;
  const stage = engine.element(node("stage"), { w: 390, h: 640 });
  const sizes = { rows: 5, rowHeight: 76, sheetOpens: 320 };
  return {
    resize: (w, h) => stage.run(springTo, { to: { w, h }, stiffness: 400, damping: 40 }),
    ...throwing(scene, stage),
    ...swiping(scene, stage),
    ...turning(scene),
    ...queueing(scene, sizes),
    ...sheeting(scene, sizes),
  };
}
