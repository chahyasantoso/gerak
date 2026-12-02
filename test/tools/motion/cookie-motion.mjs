import { arc, easeTo, seeded } from "../../../src/moves/index.ts";

/** The motion of the cookie brief, in world units and degrees; each `defects` flag breaks it the way the
 * cookie scorer's tests break a page. */

const DEG = 180 / Math.PI;
const LID_SHUT_Y = 1.32;
const LID_OPEN_Y = 1.92;
const LID_TIP = -0.35 * DEG;
const RIM_Y = 1.36 * 1.5;
const TINTS = ["#F4E6D4", "#E6ECE1", "#E5D7CE", "#F2D9C2"].map((hex) => ({
  r: parseInt(hex.slice(1, 3), 16),
  g: parseInt(hex.slice(3, 5), 16),
  b: parseInt(hex.slice(5, 7), 16),
}));

const clamp01 = (u) => Math.min(1, Math.max(0, u));
const mixN = (a, b, u) => a + (b - a) * u;
const smoothstep = (a, b, s) => {
  const u = clamp01((s - a) / (b - a));
  return u * u * (3 - 2 * u);
};
const slotY = (k) => 0.24 + 0.24 * k;
const jarX = (s) => -6 * smoothstep(720, 1440, s) + 4.4 * smoothstep(3600, 4320, s);
const rowPose = (a) => ({ x: -4.5 * a, rotate: 4.5 * a * DEG });

const heroPose = (s) => {
  const rise = smoothstep(120, 480, s);
  const out = smoothstep(480, 720, s);
  return {
    x: 1.8 * out,
    y: mixN(mixN(0.75, 2.6, rise), 0.8, out),
    z: mixN(0.8 * rise, 0, out),
    scale: mixN(1.5, 2.4, out),
    rotateX: 90 * smoothstep(120, 720, s),
  };
};

/** Flies back on an arc and fades over the last 30%, or hides at once when `hide`. */
const leave = (t, start, params, world) => {
  const pose = arc(t, start, { to: params.to, ms: 560, height: -1.2 }, world);
  if (pose === null) return null;
  return { ...pose, opacity: params.hide ? 0 : 1 - clamp01((t / 560 - 0.7) / 0.3) };
};

/** Flies out at `vx`, `vy`, `vz`, falls under gravity 9.8, bounces on y = 0 and rests within 2000 ms. */
const crumbFlight = (t, start, params) => {
  let { x, y, z } = start.pose;
  let { vx, vy, vz } = params;
  let left = t / 1000;
  while (left > 0) {
    const hit = (vy + Math.sqrt(vy * vy + 2 * 9.8 * y)) / 9.8;
    if (left < hit) {
      x += vx * left;
      z += vz * left;
      y += vy * left - 4.9 * left * left;
      break;
    }
    x += vx * hit;
    z += vz * hit;
    left -= hit;
    y = 0;
    vy = 0.35 * (9.8 * hit - vy);
    vx *= 0.5;
    vz *= 0.5;
    if (vy < 0.3) break;
  }
  const pose = { x, y, z, opacity: clamp01(t / 80) };
  return t >= 2000 ? null : pose;
};

const fadeOut = (t, start) =>
  t >= 300 ? null : { opacity: (start.pose.opacity ?? 1) * (1 - t / 300) };

export function cookieMotion({ engine, clock, node }, defects = {}) {
  const scroll = engine.value(0);
  const pointerX = engine.value(0);
  const pointerY = engine.value(0);
  const smoothPointer = { stiffness: 120, damping: 22 };
  const px = defects.rawPointer ? pointerX : engine.smooth(pointerX, smoothPointer);
  const py = defects.rawPointer ? pointerY : engine.smooth(pointerY, smoothPointer);
  const selected = engine.value(0);
  const active = engine.smooth(selected, { stiffness: 85, damping: 18.4 });

  const tilt = (element, yDeg, xDeg) => {
    element.run((t) => ({ rotateY: yDeg * t }), {}, { lane: "tiltY", time: px });
    element.run((t) => ({ rotateX: xDeg * t }), {}, { lane: "tiltX", time: py });
  };

  const jar = engine.element(node("jar"), { x: 0, y: 0, z: 0, scale: 1.5 });
  jar.run((s) => ({ x: jarX(s) }), {}, { time: scroll });
  tilt(jar, 12, 6);

  const lid = engine.element(node("lid"), { x: 0, y: LID_SHUT_Y, z: 0, rotateX: 0 });
  lid.run(
    (s) => {
      const u = smoothstep(0, 720, s);
      return { y: mixN(LID_SHUT_Y, LID_OPEN_Y, u), rotateX: LID_TIP * u };
    },
    {},
    { time: scroll },
  );
  lid.lane("seal", { mode: "replace", order: 1 });

  const cookies = [0, 1, 2, 3].map((i) => {
    const rest =
      i === 0
        ? { x: 0, y: 0.75, z: 0, scale: 1.5, rotateX: 0, rotate: 0, opacity: 1 }
        : { x: 1.8 + 4.5 * i, y: 0.8, z: 0, scale: 2.4, rotateX: 90, rotate: 0, opacity: 1 };
    const cookie = engine.element(node(`cookie-${i}`), rest);
    if (i === 0) cookie.run(heroPose, {}, { time: scroll });
    if (!defects.restartRoll) cookie.run(rowPose, {}, { lane: "row", time: active });
    cookie.run(
      (s) => ({ opacity: 1 - smoothstep(3600, 4320, s) }),
      {},
      { lane: "fade", time: scroll },
    );
    return cookie;
  });

  const note = engine.element(node("note"), { perspective: 800 });
  tilt(note, 10, -8);
  const tint = engine.element(node("tint"), { ...TINTS[0] });

  let flavour = 0;
  const select = (k) => {
    if (k === flavour) return;
    flavour = k;
    if (defects.restartRoll) {
      const roll = (t) => (t > 720 ? null : rowPose(k * smoothstep(0, 720, t)));
      for (const cookie of cookies) cookie.run(roll, {}, { lane: "row" });
    } else selected.set(k);
    tint.run(easeTo, { to: TINTS[k], ms: 400 });
  };

  let zone = 0;
  const scrollTo = (y) => {
    scroll.set(y);
    const next = y < 1980 ? 0 : Math.min(3, Math.floor((y - 1440) / 540));
    if (next === zone) return;
    zone = next;
    select(next);
  };

  const records = [];
  let serial = 0;
  let sealed = false;
  let crumbs = [];

  const aim = (record, ms) => {
    const flying = Math.max(0, record.landsAt - clock.now());
    const length = Math.max(ms, flying);
    record.el.run(arc, { to: { x: 0, y: slotY(record.slot), z: 0 }, ms: length, height: 0 });
    record.landsAt = clock.now() + length;
  };

  const add = (kind, fromX, fromY) => {
    if (records.length >= 6 || sealed) return;
    const taken = new Set(records.map((record) => record.slot));
    let slot = 0;
    while (taken.has(slot)) slot += 1;
    if (defects.slotByLanded) slot = records.filter((r) => r.landsAt <= clock.now()).length;
    const jx = jarX(scroll.current);
    const pose = { x: fromX - jx, y: fromY, z: 0, scale: 1.5, rotateY: 53 * serial, opacity: 1 };
    const el = engine.element(node("jar-cookie", { flavour: kind }), pose);
    el.run((s) => ({ x: jarX(s) }), {}, { lane: "jar", time: scroll });
    const to = { x: 0, y: slotY(slot), z: 0 };
    if (defects.snapAdd) el.run((t) => (t > 0 ? null : to), {}, { at: clock.now() + 20 });
    else el.run(arc, { to, ms: 620, height: -1.6 });
    records.push({ el, flavour: kind, slot, landsAt: clock.now() + 620 });
    serial += 1;
  };

  const unseal = () => {
    sealed = false;
    lid.release("seal", { ms: 480 });
    for (const crumb of crumbs) crumb.remove(fadeOut, {});
    crumbs = [];
  };

  const remove = (kind, toX, toY) => {
    let pick;
    for (const record of records)
      if (record.flavour === kind && (pick === undefined || record.slot > pick.slot)) pick = record;
    if (pick === undefined) return;
    records.splice(records.indexOf(pick), 1);
    const to = { x: toX - jarX(scroll.current), y: toY, z: 0 };
    pick.el.remove(leave, { to, hide: defects.hideOnRemove === true });
    for (const record of records)
      if (record.slot > pick.slot) {
        record.slot -= 1;
        aim(record, 220);
      }
    if (sealed) unseal();
  };

  const seal = () => {
    if (records.length !== 6 || sealed) return;
    sealed = true;
    lid.run(easeTo, { to: { y: LID_SHUT_Y, rotateX: 0 }, ms: 560 }, { lane: "seal" });
    const at = clock.now() + 560;
    const random = defects.randomCrumbs ? Math.random : seeded(42);
    const cx = jarX(scroll.current);
    crumbs = Array.from({ length: 12 }, (_, i) => {
      const angle = (i / 12) * 2 * Math.PI;
      const out = 0.6 + 0.8 * random();
      const pose = {
        x: cx + 0.9 * Math.cos(angle),
        y: RIM_Y,
        z: 0.9 * Math.sin(angle),
        opacity: 0,
      };
      const crumb = engine.element(node("crumb"), pose);
      const params = {
        vx: out * Math.cos(angle),
        vy: 1 + 1.5 * random(),
        vz: out * Math.sin(angle),
      };
      crumb.run(crumbFlight, params, { at });
      return crumb;
    });
  };

  return {
    scroll: scrollTo,
    point: (clientX, clientY) => {
      pointerX.set((clientX / 1280) * 2 - 1);
      pointerY.set((clientY / 720) * 2 - 1);
    },
    dot: select,
    add,
    remove,
    seal,
  };
}
