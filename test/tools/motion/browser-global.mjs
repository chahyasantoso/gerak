export default function motion() {
  const el = document.querySelector(".box");
  return { noop: () => el };
}
