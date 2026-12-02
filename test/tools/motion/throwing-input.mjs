export default function motion({ engine, node }) {
  engine.element(node("box"), { x: 0 });
  return {
    boom: () => {
      throw new Error("kaboom");
    },
  };
}
