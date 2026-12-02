let count = 0;

export default function motion({ engine, node }) {
  count += 1;
  engine.element(node("box"), { x: count * 100 });
  return {};
}
