/** Returns `value` when defined and finite, otherwise `fallback`. */
export function finiteOr(value: number | undefined, fallback: number): number {
  return value !== undefined && Number.isFinite(value) ? value : fallback;
}

export interface NodeTracker<N extends object, P> {
  label(node: N): number;
  labelOf(node: N): number | undefined;
  cut(node: N): void;
  cuts(node: N): number;
  keep(node: N, place: P): boolean;
  hasKept(node: N): boolean;
  take(node: N): P | undefined;
  forget(node: N): void;
  kept(): IterableIterator<[N, P]>;
  clear(): void;
}

/** Tracks 0-based labels, cut counts, and kept placeholders for a writer's nodes. */
export function createNodeTracker<N extends object, P>(): NodeTracker<N, P> {
  let labels = new WeakMap<N, number>();
  let cutCounts = new WeakMap<N, number>();
  const keptPlaces = new Map<N, P>();
  let nextLabel = 0;

  return {
    label: (node) => {
      const existing = labels.get(node);
      if (existing !== undefined) return existing;
      const assigned = nextLabel;
      nextLabel += 1;
      labels.set(node, assigned);
      return assigned;
    },
    labelOf: (node) => labels.get(node),
    cut: (node) => {
      cutCounts.set(node, (cutCounts.get(node) ?? 0) + 1);
    },
    cuts: (node) => cutCounts.get(node) ?? 0,
    keep: (node, place) => {
      if (keptPlaces.has(node)) return false;
      keptPlaces.set(node, place);
      return true;
    },
    hasKept: (node) => keptPlaces.has(node),
    take: (node) => {
      const place = keptPlaces.get(node);
      keptPlaces.delete(node);
      return place;
    },
    forget: (node) => {
      labels.delete(node);
      keptPlaces.delete(node);
    },
    kept: () => keptPlaces.entries(),
    clear: () => {
      labels = new WeakMap();
      cutCounts = new WeakMap();
      keptPlaces.clear();
      nextLabel = 0;
    },
  };
}
