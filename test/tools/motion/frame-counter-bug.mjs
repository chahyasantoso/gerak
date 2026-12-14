export default function motion({ engine, node }) {
  const box = engine.element(node("box"), { x: 0 });
  const counter = engine.value(0);
  box.run((t) => ({ x: t * 10 }), undefined, { time: counter });
  return {
    go: () => {
      const end = engine.time().current + 200;
      const stop = engine.watch(engine.time(), (now) => {
        if (now <= end) counter.set(counter.current + 1);
        else stop();
      });
    },
  };
}
