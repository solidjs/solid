// main 59c0ad9c behind the prototype's test API (prod build). Actions resume synchronously:
// each step yields a thenable whose callback run() calls, so main's action steps run in place.
import * as M from "/tmp/claude-0/m5c/main5c.mjs";
export const NONE = Symbol("none");
export class NotReady extends Error {}
export const stats = { p: 0, d: 0, e: 0, ready: 0, visit: 0, land: 0, scan: 0, climb: 0, own: 0, mark: 0, byName: {}, names: true };
export const resetStats = () => {};
export const flush = () => M.flush();
export function createSignal(v, name) {
  const [g, s] = M.createSignal(v, name ? { name } : undefined);
  return [g, x => s(() => x)];
}
export const createMemo = (fn, name) => M.createMemo(function () { const o = M.getOwner(); if (o) o.__nm = name; return fn.apply(this, arguments); }, name ? { name } : undefined);
export const createRenderEffect = (fn, cb, name) => M.createRenderEffect(function () { const o = M.getOwner(); if (o) o.__nm = name; return fn.apply(this, arguments); }, cb);
export const createRoot = fn => M.createRoot(fn);
export const getOwner = M.getOwner;
export const onCleanup = M.onCleanup;
export const untrack = M.untrack;
export const latest = g => M.latest(g);
export const isPending = g => M.isPending(g);
export const tick = () => new Promise(r => setTimeout(r, 0));
export function action() {
  const queue = []; let cb = null, started = false;
  const h = { done: false };
  const gen = function* () {
    for (;;) {
      const f = queue.shift();
      if (f === "end") return void (h.done = true);
      f();
      yield { then(r) { cb = r; } };
    }
  };
  const next = () => { const c = cb; cb = null; if (c) c(); };
  return Object.assign(h, {
    run(fn) { queue.push(fn); if (!started) { started = true; M.action(gen)().catch(() => {}); } else next(); },
    end() { queue.push("end"); next(); }
  });
}
