// main 59c0ad9c behind the prototype's bench interface (prod build)
import * as M from "/tmp/claude-0/m59/main59.mjs";
export const flush = M.flush;
export const createSignal = v => M.createSignal(v);
export const createMemo = fn => M.createMemo(fn);
export const createRenderEffect = (fn, cb) => M.createRenderEffect(fn, cb);
export const createRoot = fn => M.createRoot(fn);
export function action() {
  const queue = []; let res, started = false;
  const h = { done: false };
  const a = M.action(function* () {
    for (;;) { const f = queue.shift(); if (f === "end") return void (h.done = true); f(); yield new Promise(r => (res = r)); }
  });
  return Object.assign(h, {
    run(fn) { queue.push(fn); if (!started) { started = true; a(); } else res(); },
    end() { queue.push("end"); res(); }
  });
}
