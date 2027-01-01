// The prototype behind the signatures of @solidjs/signals that the other thread's random harness imports
// (/mnt/project-files/random-harness-2027-01-01). One engine per page or program: a new one at every createRoot.
// Two modelling choices, both stated in the report:
// - createRenderEffect(compute, apply) is a memo for compute plus a leaf effect for apply. The prototype's effects
//   do not own content that waits; a compute that builds content needs a run, which only memos have.
// - mapArray rows are keyed by value.
import { createEngine } from "../engine.mjs";
let e = createEngine();
export const createRoot = fn => { e = createEngine(); let r; r = e.createRoot(() => fn(() => r.dispose())); return r.value; };
export const createSignal = (...a) => e.createSignal(...a);
export const createMemo = (...a) => e.createMemo(...a);
export const createRenderEffect = (f, cb) => (typeof process !== "undefined" && process.env.LEAF ? e.createEffect(f, cb) : e.createEffect(e.createMemo(f), cb));
export const flush = () => e.flush();
export const onCleanup = f => e.onCleanup(f);
export const createOptimistic = v => e.createOptimistic(v);
export const action = g => e.action(g);
export const mapArray = (list, fn) => e.mapList(list, fn, x => x);
export const latest = f => e.latest(f);
export const isPending = f => e.isPending(f);
export const refresh = f => e.refresh(f);
const missing = name => () => { throw new Error(name + " is not in the prototype"); };
export const createEffect = missing("createEffect");
export const createOptimisticStore = missing("createOptimisticStore");
