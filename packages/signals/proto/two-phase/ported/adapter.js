// Adapter: main's API surface over the prototype engine (sync subset).
const E = await import(process.env.PROTO || "/home/user/proto2p/engine.js");
export const flush = fn => { if (typeof fn === "function") fn(); E.flush(); };
export const untrack = E.untrack;
export const createRoot = E.createRoot;
export const getOwner = E.getOwner;
export function createSignal(v, opts) {
  if (typeof v === "function") {
    const m = E.createMemo(v);
    return [m, () => { throw new Error("writable memo not in prototype"); }];
  }
  const [get, set] = E.createSignal(v);
  const n = get.node;
  if (opts && "equals" in opts) n.equals = opts.equals;
  const setter = x => {
    const nv = typeof x === "function" ? x(n.pv !== E.NONE ? n.pv : n.v) : x;
    set(nv);
    return nv;
  };
  return [get, setter];
}
export function createMemo(fn, opts) {
  let prev;
  const m = E.createMemo(() => (prev = fn(prev)));
  if (opts && "equals" in opts) m.node.equals = opts.equals;
  return m;
}
export function createRenderEffect(compute, effect) {
  let prev;
  E.createRenderEffect(compute, v => {
    const p = prev;
    prev = v;
    effect && effect(v, p);
  });
}
export const createEffect = createRenderEffect;
export const onCleanup = E.onCleanup;
export const latest = g => E.latest(g);
export const isPending = g => E.isPending(g);
const missing = name => () => { throw new Error(`${name} not in prototype`); };
export const createErrorBoundary = missing("createErrorBoundary");
export const createLoadingBoundary = missing("createLoadingBoundary");
export const refresh = missing("refresh");
export const resolve = missing("resolve");
export const resetErrorHalt = missing("resetErrorHalt");
