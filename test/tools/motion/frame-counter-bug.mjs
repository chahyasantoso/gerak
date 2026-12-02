export default function motion({ engine, clock, node }) {
  const box = engine.element(node("box"), { x: 0 });
  const counter = engine.value(0);
  box.run((t) => ({ x: t * 10 }), undefined, { time: counter });
  return {
    go: () => {
      const end = clock.now() + 200;
      const tick = () => {
        if (clock.now() <= end) {
          counter.set(counter.current + 1);
          clock.schedule(tick);
        }
      };
      clock.schedule(tick);
    },
  };
}
