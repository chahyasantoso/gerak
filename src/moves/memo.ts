/** `prepare(key)` worked out once per key object and kept while the key lives. A move's params and its
 * start are never changed in place, so what they give stays true. */
export function memo<K extends object, R>(prepare: (key: K) => R): (key: K) => R {
  const known = new WeakMap<K, { readonly value: R }>();
  return (key) => {
    const found = known.get(key);
    if (found !== undefined) return found.value;
    const value = prepare(key);
    known.set(key, { value });
    return value;
  };
}
