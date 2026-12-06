export default function motion(scene) {
  const { engine } = scene;
  const scroll = engine.value(0);
  const smoothed = engine.smooth(scroll);
  const slider = engine.element(scene.node("slider"), { x: 0 });
  const bystander = engine.element(scene.node("bystander"), { x: 0 });
  const cutter = engine.element(scene.node("cutter"), { x: 0 });
  slider.run((t) => ({ x: t }), null, { time: smoothed });

  return {
    jumpSlider: () => {
      scroll.set(500, { jump: true });
    },
    jumpBoth: () => {
      scroll.set(500, { jump: true });
      bystander.run(() => ({ x: 500 }), null);
    },
    cutElement: () => {
      cutter.cut();
      cutter.run(() => ({ x: 500 }), null);
    },
  };
}
