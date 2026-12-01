import { createEngine } from "gerak";
import { createDomWriter, createFrameClock } from "gerak/dom";
import { clamp, ease, easeTo, follow, kick, mix, springTo } from "gerak/moves";

const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

if (!reduced) {
  const clock = createFrameClock();
  const engine = createEngine({ clock, writer: createDomWriter() });

  /** Normalized progress [0, 1] within `[start, end]`. */
  const seg = (u, start, end) => clamp((u - start) / (end - start), 0, 1);

  // Scroll value [0, 1] — moves on `{ time: scrollV }` never return null so they stay bidirectional.
  const scrollV = engine.value(0);
  const readScroll = () => {
    const max = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
    return clamp(window.scrollY / max, 0, 1);
  };

  // Top progress bar
  const progressBar = engine.element(document.getElementById("progress-bar"), { scaleX: 0 });
  progressBar.run((u) => ({ scaleX: clamp(u, 0, 1) }), {}, { time: scrollV });

  // Backdrop & Portal Wipe
  const gridBg = engine.element(document.getElementById("grid-bg"), { y: 0 });
  gridBg.run((u) => ({ y: -u * 60 }), {}, { time: scrollV });

  const wipe = engine.element(document.getElementById("portal-wipe"), { scale: 0, opacity: 0 });
  wipe.run(
    (u) => {
      const p = seg(u, 0.42, 0.62);
      const fade = p > 0.72 ? 1 - seg(p, 0.72, 1) : seg(p, 0, 0.15);
      return { scale: ease.expoInOut(p) * 32, opacity: fade };
    },
    {},
    { time: scrollV },
  );

  const horizon = engine.element(document.getElementById("backdrop-horizon"), { opacity: 0 });
  horizon.run((u) => ({ opacity: ease.cubicInOut(seg(u, 0.48, 0.62)) }), {}, { time: scrollV });

  const sun = engine.element(document.getElementById("sun-orb"), {
    y: 80,
    scale: 0.75,
    opacity: 0,
  });
  sun.run(
    (u) => {
      const p = ease.cubicOut(seg(u, 0.52, 0.76));
      return { y: mix(80, 0, p), scale: mix(0.75, 1, p), opacity: p };
    },
    {},
    { time: scrollV },
  );

  // SVG Ribbon + Path-Following Comet
  const ribbonEl = document.getElementById("ribbon-path");
  const ribbon = engine.element(ribbonEl, { draw: 0, opacity: 0 });
  ribbon.run(
    (u) => {
      const p = seg(u, 0.68, 0.96);
      return { draw: ease.cubicInOut(p), opacity: seg(p, 0, 0.08) };
    },
    {},
    { time: scrollV },
  );

  const totalLen = ribbonEl.getTotalLength();
  const comet = engine.element(document.getElementById("comet"), {
    x: 80,
    y: 432,
    rotate: 0,
    opacity: 0,
  });
  comet.run(
    (u) => {
      const p = ease.cubicInOut(seg(u, 0.68, 0.96));
      const pt = ribbonEl.getPointAtLength(p * totalLen);
      const next = ribbonEl.getPointAtLength(Math.min(totalLen, p * totalLen + 2));
      const vw = window.innerWidth / 1000;
      const vh = window.innerHeight / 600;
      const rotate = Math.atan2((next.y - pt.y) * vh, (next.x - pt.x) * vw) * (180 / Math.PI);
      const fadeIn = seg(u, 0.68, 0.71);
      const fadeOut = 1 - seg(u, 0.93, 0.97);
      return { x: pt.x * vw, y: pt.y * vh, rotate, opacity: Math.min(fadeIn, fadeOut) };
    },
    {},
    { time: scrollV },
  );

  // Continuous Stickman Subject across all 4 chapters
  const rig = engine.element(document.getElementById("rig"), {
    x: 140,
    y: 0,
    rotate: 0,
    scaleX: 1,
    scaleY: 1,
  });
  const torso = engine.element(document.getElementById("torso"), { rotate: 0 });
  const head = engine.element(document.getElementById("head"), { rotate: 0 });
  const scarf = engine.element(document.getElementById("scarf"), { rotate: 0 });
  const legLU = engine.element(document.getElementById("leg-l-upper"), { rotate: 0 });
  const legLL = engine.element(document.getElementById("leg-l-lower"), { rotate: 0 });
  const legRU = engine.element(document.getElementById("leg-r-upper"), { rotate: 0 });
  const legRL = engine.element(document.getElementById("leg-r-lower"), { rotate: 0 });
  const armLU = engine.element(document.getElementById("arm-l-upper"), { rotate: 0 });
  const armLL = engine.element(document.getElementById("arm-l-lower"), { rotate: 0 });
  const armRU = engine.element(document.getElementById("arm-r-upper"), { rotate: 0 });
  const armRL = engine.element(document.getElementById("arm-r-lower"), { rotate: 0 });

  // Scroll-scrubbed rig locomotion (walk -> crouch -> leap + flip -> stand)
  rig.run(
    (u) => {
      const vw = window.innerWidth;
      const startX = vw * 0.62;
      const crouchX = vw * 0.42;
      const landX = vw * 0.24;

      if (u < 0.36) {
        const w = seg(u, 0, 0.36);
        const bob = -Math.abs(Math.sin(w * Math.PI * 5)) * 7;
        return { x: mix(startX, crouchX, w), y: bob, rotate: 0, scaleX: 1, scaleY: 1 };
      }
      if (u < 0.44) {
        const c = ease.quadOut(seg(u, 0.36, 0.44));
        return {
          x: crouchX,
          y: mix(0, 12, c),
          rotate: 0,
          scaleX: mix(1, 1.15, c),
          scaleY: mix(1, 0.82, c),
        };
      }
      if (u < 0.64) {
        const l = seg(u, 0.44, 0.64);
        const arcY = -190 * 4 * l * (1 - l);
        const stretch = l < 0.2 ? mix(0.86, 1.14, l / 0.2) : 1;
        return {
          x: mix(crouchX, landX, ease.sineInOut(l)),
          y: mix(12, 0, Math.min(1, l * 3)) + arcY,
          rotate: -360 * ease.cubicInOut(l),
          scaleX: l < 0.2 ? 0.9 : 1,
          scaleY: stretch,
        };
      }
      return { x: landX, y: 0, rotate: -360, scaleX: 1, scaleY: 1 };
    },
    {},
    { time: scrollV },
  );

  // Scroll-scrubbed joint poses
  const walkSwing = (u, phase) => {
    const w = seg(u, 0, 0.36);
    const fadeOut = 1 - seg(u, 0.33, 0.38);
    return Math.sin(w * Math.PI * 5 + phase) * fadeOut;
  };

  torso.run(
    (u) => {
      if (u < 0.36) return { rotate: -8 * (1 - seg(u, 0.33, 0.36)) };
      if (u < 0.44) return { rotate: mix(0, -24, ease.quadOut(seg(u, 0.36, 0.44))) };
      if (u < 0.64) return { rotate: mix(-24, 0, ease.cubicInOut(seg(u, 0.44, 0.64))) };
      return { rotate: 0 };
    },
    {},
    { time: scrollV },
  );

  const driveLegUpper = (el, phase, crouchDeg, tuckDeg, standDeg) =>
    el.run(
      (u) => {
        if (u < 0.36) return { rotate: walkSwing(u, phase) * 32 };
        if (u < 0.44) return { rotate: mix(0, crouchDeg, seg(u, 0.36, 0.44)) };
        if (u < 0.64) {
          const l = seg(u, 0.44, 0.64);
          return {
            rotate:
              l < 0.5 ? mix(crouchDeg, tuckDeg, l * 2) : mix(tuckDeg, standDeg, (l - 0.5) * 2),
          };
        }
        return { rotate: standDeg };
      },
      {},
      { time: scrollV },
    );

  const driveLegLower = (el, phase, crouchDeg, tuckDeg, standDeg) =>
    el.run(
      (u) => {
        if (u < 0.36) return { rotate: -Math.max(0, walkSwing(u, phase)) * 46 - 6 };
        if (u < 0.44) return { rotate: mix(-6, crouchDeg, seg(u, 0.36, 0.44)) };
        if (u < 0.64) {
          const l = seg(u, 0.44, 0.64);
          return {
            rotate:
              l < 0.5 ? mix(crouchDeg, tuckDeg, l * 2) : mix(tuckDeg, standDeg, (l - 0.5) * 2),
          };
        }
        return { rotate: standDeg };
      },
      {},
      { time: scrollV },
    );

  driveLegUpper(legLU, 0, 32, 56, 8);
  driveLegLower(legLL, 0, -58, -86, -8);
  driveLegUpper(legRU, Math.PI, 24, 48, -8);
  driveLegLower(legRL, Math.PI, -48, -80, 0);

  armLU.run(
    (u) => {
      if (u < 0.36) return { rotate: walkSwing(u, Math.PI) * 26 };
      if (u < 0.44) return { rotate: mix(0, -42, seg(u, 0.36, 0.44)) };
      if (u < 0.64) return { rotate: mix(-42, 135, ease.cubicOut(seg(u, 0.44, 0.64))) };
      return { rotate: mix(135, 16, ease.cubicOut(seg(u, 0.64, 0.72))) };
    },
    {},
    { time: scrollV },
  );

  armRU.run(
    (u) => {
      if (u < 0.36) return { rotate: walkSwing(u, 0) * 26 };
      if (u < 0.44) return { rotate: mix(0, -34, seg(u, 0.36, 0.44)) };
      if (u < 0.64) return { rotate: mix(-34, 120, ease.cubicOut(seg(u, 0.44, 0.64))) };
      return { rotate: mix(120, -14, ease.cubicOut(seg(u, 0.64, 0.72))) };
    },
    {},
    { time: scrollV },
  );

  scarf.run((u) => ({ rotate: 14 + Math.sin(u * Math.PI * 10) * 12 }), {}, { time: scrollV });

  // Floating companion using follow() + world.poseOf() on clock, tracking scroll-driven rig
  const companion = engine.element(document.getElementById("companion"), { x: 140, y: -92 });
  companion.run(follow, { target: rig, offset: { x: -64, y: -92 }, ms: 360 });
  companion.run((t) => ({ y: Math.sin(t * 0.004) * 6 }), {}, { lane: "float" });

  // Interactive wind gust on scarf (add lane) when clicking the stickman
  const rigNode = document.getElementById("rig");
  rigNode.addEventListener("click", () => {
    scarf.run(kick, { speed: { rotate: -340 }, stiffness: 160, damping: 9 }, { lane: "gust" });
    rig.run(kick, { speed: { y: -110 }, stiffness: 240, damping: 14 }, { lane: "impact" });
  });

  // Interactive hover lane on the stickman (replace lane blends cleanly over scroll pose)
  rig.lane("hover", { mode: "replace", order: 2 });
  armRU.lane("hover", { mode: "replace", order: 2 });
  armRL.lane("hover", { mode: "replace", order: 2 });
  rigNode.addEventListener("pointerenter", () => {
    rig.run(
      springTo,
      { to: { scaleX: 1.08, scaleY: 1.08 }, stiffness: 260, damping: 18 },
      { lane: "hover" },
    );
    armRU.run(springTo, { to: { rotate: 148 }, stiffness: 240, damping: 16 }, { lane: "hover" });
    armRL.run((t) => ({ rotate: 24 + Math.sin(t * 0.018) * 26 }), {}, { lane: "hover" });
  });
  rigNode.addEventListener("pointerleave", () => {
    rig.release("hover", { ms: 220 });
    armRU.release("hover", { ms: 220 });
    armRL.release("hover", { ms: 220 });
  });

  // Interactive hover lane on editorial cards & CTA
  document.querySelectorAll(".card").forEach((cardNode) => {
    const cardEl = engine.element(cardNode, { y: 28, opacity: 0, scale: 0.98 });
    cardEl.lane("hover", { mode: "replace", order: 2 });
    cardNode.dataset.revealed = "false";

    cardNode.addEventListener("pointerenter", () => {
      cardEl.run(
        springTo,
        { to: { scale: 1.02, y: -4 }, stiffness: 280, damping: 20 },
        { lane: "hover" },
      );
    });
    cardNode.addEventListener("pointerleave", () => {
      cardEl.release("hover", { ms: 220 });
    });

    cardNode._gerakEl = cardEl;
  });

  // Autonomous threshold triggers via IntersectionObserver (editorial reveals + landing kick)
  let landedOnce = false;
  const observer = new IntersectionObserver(
    (entries) => {
      const now = clock.now();
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        const chapter = Number(entry.target.dataset.chapter);
        const card = entry.target.querySelector(".card");
        if (card && card.dataset.revealed === "false") {
          card.dataset.revealed = "true";
          card._gerakEl.run(
            springTo,
            { to: { y: 0, scale: 1 }, stiffness: 160, damping: 20 },
            { at: now },
          );
          card._gerakEl.run(
            easeTo,
            { to: { opacity: 1 }, ms: 360, ease: ease.quadOut },
            { at: now },
          );
        }
        if (chapter === 2 && !landedOnce) {
          landedOnce = true;
          rig.run(
            kick,
            { speed: { y: 140, scaleY: -1.1, scaleX: 0.9 }, stiffness: 260, damping: 14 },
            { lane: "impact", at: now },
          );
        }
      }
    },
    { threshold: 0.35 },
  );

  document.querySelectorAll(".chapter").forEach((section) => observer.observe(section));

  // Sync scroll value
  const onScroll = () => scrollV.set(readScroll());
  window.addEventListener("scroll", onScroll, { passive: true });
  window.addEventListener("resize", onScroll);
  onScroll();

  document.getElementById("cta-top").addEventListener("click", (e) => {
    e.preventDefault();
    window.scrollTo({ top: 0, behavior: "smooth" });
  });
}
