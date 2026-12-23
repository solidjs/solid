import { createOptimistic } from "solid-js";

/**
 * `createOptimisticStore` with one optimistic signal over the whole value, for
 * engine tests whose repro uses a store only to hold a guess.
 */
export function createSignalStore<T extends object>(
  init: T | (() => any),
  seed?: T,
  _o?: any
): any {
  const [value, set] = createOptimistic<T>(init as any);
  const store = new Proxy((Array.isArray(seed ?? init) ? [] : {}) as T, {
    get(_, k) {
      const v: any = value();
      return typeof v[k] === "function" ? v[k].bind(v) : v[k];
    },
    has: (_, k) => k in (value() as any)
  });
  const write = (fn: (draft: T) => T | void) =>
    set(((prev: T) => {
      const draft = structuredClone(prev);
      return fn(draft) ?? draft;
    }) as any);
  return [store, write];
}
