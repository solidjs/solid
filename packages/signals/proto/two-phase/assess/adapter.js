// Adapter: main's API surface over the frozen two-phase prototype (v20).
// Unsupported features throw "UNSUPPORTED <name>" so they sort apart from
// semantic failures; adapter gaps throw "ADAPTER <what>".
const E = await import(process.env.PROTO || "/home/user/proto2p/engine.js");
Object.defineProperty(E.NotReady, "name", { value: "NotReadyError" });
export const NotReadyError = E.NotReady;
export const flush = fn => { if (typeof fn === "function") fn(); E.flush(); };
export const untrack = E.untrack;
export const createRoot = E.createRoot;
export const getOwner = E.getOwner;
export const onCleanup = E.onCleanup;
const unsupported = name => () => { throw new Error(`UNSUPPORTED ${name}`); };
// features the prototype lacks that a test reaches without calling a missing
// export: recorded here, reported by setup.js after the test
const hits = (globalThis.__UNSUPPORTED__ ||= new Set());
const hit = name => hits.add(name);
const opt = (n, o) => {
  if (o && "equals" in o) n.equals = o.equals;
  if (o && o.name) n.name = o.name;
};
export function createSignal(v, o) {
  if (typeof v === "function") throw new Error("UNSUPPORTED writable memo (createSignal(fn))");
  const [get, set] = E.createSignal(v);
  const n = get.node;
  opt(n, o);
  if (o && o.unobserved) hit("unobserved callback");
  return [get, x => {
    const nv = typeof x === "function" ? x(n.pv !== E.NONE ? n.pv : n.v) : x;
    set(nv);
    return nv;
  }];
}
export function createMemo(fn, o) {
  if (o && "loadingValue" in o) throw new Error("UNSUPPORTED loadingValue");
  if (o && o.lazy) hit("lazy memo");
  if (o && o.unobserved) hit("unobserved callback");
  let prev;
  const m = E.createMemo(() => {
    let v;
    try {
      v = fn(prev);
    } catch (e) {
      if (!(e instanceof E.NotReady)) hit("error thrown by a computation");
      throw e;
    }
    if (v && typeof v.next === "function" && typeof v[Symbol.iterator] === "function") hit("generator memo");
    if (v && typeof v.then === "function")
      return v.then(
        x => {
          if (x && typeof x[Symbol.asyncIterator] === "function") hit("async iterable memo");
          return (prev = x);
        },
        e => {
          hit("rejected async memo");
          return new Promise(() => {});
        }
      );
    if (v && typeof v[Symbol.asyncIterator] === "function") throw new Error("UNSUPPORTED async iterable memo");
    return (prev = v);
  });
  opt(m.node, o);
  return m;
}
// main: effect(value, prev) may return a cleanup, run before the next effect and on dispose
function effectOf(compute, effectFn, kind) {
  if (effectFn && typeof effectFn === "object") effectFn = effectFn.effect;
  let prev, cleanup, first = true;
  E.createRenderEffect(compute, v => {
    if (typeof cleanup === "function") cleanup();
    const p = first ? undefined : prev;
    first = false;
    prev = v;
    cleanup = effectFn && effectFn(v, p);
  }, kind);
  E.onCleanup(() => typeof cleanup === "function" && cleanup());
}
export const createRenderEffect = (c, e) => effectOf(c, e, "render");
export const createEffect = (c, e) => effectOf(c, e, "user");
const node = (fn, what) => {
  if (fn && fn.node) return fn;
  throw new Error(`ADAPTER ${what} of a thunk (prototype takes an accessor)`);
};
export const latest = fn => E.latest(node(fn, "latest"));
export const isPending = fn => E.isPending(node(fn, "isPending"));
export function createOptimistic(first, o) {
  const get = typeof first === "function" ? createMemo(first, o) : createSignal(first, o)[0];
  const n = get.node;
  return [get, x => {
    const cur = n.dv !== E.NONE ? n.dv : n.pv !== E.NONE ? n.pv : n.v;
    const nv = typeof x === "function" ? x(cur) : x;
    E.setOptimistic(get, nv);
    return nv;
  }];
}
export function refresh(target) {
  if (!target || !target.node) throw new Error("ADAPTER refresh of a non-accessor");
  if (target.node.kind === "s") return Promise.resolve(target());
  E.refresh(target);
  return Promise.resolve();
}
// main: action(gen) returns a function; each call is one hold that ends when the body returns
export function action(body) {
  return (...args) => {
    const t = E.action();
    return new Promise((res, rej) => {
      let it = null;
      const finish = (ok, v) => (t.end(), ok ? res(v) : rej(v));
      const step = (method, v) => {
        let r;
        try {
          t.run(() => {
            if (!it) {
              const out = body(...args);
              if (out && typeof out.next === "function") it = out;
              else r = { done: true, value: out };
            }
            if (!r) r = it[method](v);
          });
        } catch (e) {
          return finish(false, e);
        }
        if (r && typeof r.then === "function" && !("done" in r))
          // async generator: the step result itself is a promise; the next step runs in the hold
          return void r.then(x => after(x), e => finish(false, e));
        after(r);
      };
      const after = r => {
        if (r.done) {
          if (r.value && typeof r.value.then === "function") r.value.then(x => finish(true, x), e => finish(false, e));
          else finish(true, r.value);
        } else Promise.resolve(r.value).then(x => step("next", x), e => step("throw", e));
      };
      step("next");
    });
  };
}
export const runWithOwner = unsupported("runWithOwner");
export const resolve = unsupported("resolve");
export const onSettled = unsupported("onSettled");
