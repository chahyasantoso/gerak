const QUERY = "(prefers-reduced-motion: reduce)";

/** Whether the visitor has asked for reduced motion, by `prefers-reduced-motion: reduce`. */
export function reducedMotion(): boolean {
  return matchMedia(QUERY).matches;
}

/** Turns the engine's reduced motion on while the visitor's own setting asks for it, also when they change it with the
 * page open. Call it before the first run. Returns a function that stops following it. */
export function obeyReducedMotion(engine: { reduceMotion(on: boolean): void }): () => void {
  const setting = matchMedia(QUERY);
  const follow = (): void => engine.reduceMotion(setting.matches);
  follow();
  setting.addEventListener("change", follow);
  return () => setting.removeEventListener("change", follow);
}
