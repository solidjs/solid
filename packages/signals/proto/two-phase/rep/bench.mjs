// Representation benchmark: time (min of batches) and bytes allocated per update.
// node --expose-gc --max-semi-space-size=256 bench.mjs <engine> <mode> [filter]
// mode: none | flight (unrelated async asked, never answered) | hold (action holding
// a write read by an unanswered async memo) | deep (flight reaching its effect through 100 memos)
import { PerformanceObserver } from "node:perf_hooks";
const [file, mode = "none", filter] = process.argv.slice(2);
const E = await import(file);
if (E.stats) E.stats.names = false;
let gcs = 0;
new PerformanceObserver(l => (gcs += l.getEntries().length)).observe({ entryTypes: ["gc"] });
function outstanding() {
  if (mode === "none") return;
  const [k, setK] = E.createSignal(0);
  const m = E.createMemo(() => (k() ? new Promise(() => {}) : 0));
  E.createRenderEffect(m, () => {});
  E.flush();
  if (mode === "deep") {
    let x = m;
    for (let i = 0; i < 100; i++) { const p = x; x = E.createMemo(() => p()); }
    E.createRenderEffect(x, () => {});
    E.flush();
  }
  if (mode === "hold") { const t = E.action(); t.run(() => setK(1)); E.flush(); }
  else setK(1), E.flush();
}
const tick = () => new Promise(r => setTimeout(r, 0));
const hop = async () => { for (let i = 0; i < 6; i++) await null; };
const CHECK = !!process.env.CHECK;
async function bench(name, setup, iters) {
  if (filter && !name.startsWith(filter)) return;
  let run;
  E.createRoot(() => (run = setup()));
  outstanding();
  await tick(); // let a hold's action body reach its yield
  for (let i = 0; i < 200; i++) { const r = run(i); if (r) await r; }
  let best = Infinity;
  for (let b = 0; b < 15; b++) {
    const t = performance.now();
    for (let i = 0; i < iters / 5; i++) { const r = run(i); if (r) await r; }
    best = Math.min(best, (performance.now() - t) / (iters / 5));
  }
  // allocation: young generation large enough that no GC runs while measuring
  let bytes = NaN, ok = 0; // min of 3 GC-free samples
  for (let tries = 0; tries < 8 && ok < 3; tries++) {
    globalThis.gc(); await tick();
    const g0 = gcs, h0 = process.memoryUsage().heapUsed, n = 50;
    for (let i = 0; i < n; i++) { const r = run(i); if (r) await r; }
    const h1 = process.memoryUsage().heapUsed;
    await tick();
    await tick();
    if (gcs === g0) ok++, (bytes = Math.min(isNaN(bytes) ? Infinity : bytes, (h1 - h0) / n));
  }
  console.log(`${name.padEnd(12)} ${(best * 1000).toFixed(2).padStart(9)}us ${isNaN(bytes) ? "   gc?" : Math.round(bytes).toString().padStart(7)}B`);
}
console.log("#", file.split("/").pop(), mode);
const fan = (w, f) => Array.from({ length: w }, f);
await bench("chain100", () => {
  const [s, set] = E.createSignal(0); let m = s;
  for (let i = 0; i < 100; i++) { const p = m; m = E.createMemo(() => p() + 1); }
  E.createRenderEffect(m, () => {});
  return i => { set(i + 1); E.flush(); };
}, 2000);
await bench("fan100", () => {
  const [s, set] = E.createSignal(0);
  for (let i = 0; i < 100; i++) { const m = E.createMemo(() => s() + i); E.createRenderEffect(m, () => {}); }
  return i => { set(i + 1); E.flush(); };
}, 2000);
await bench("effects100", () => {
  const [s, set] = E.createSignal(0);
  for (let i = 0; i < 100; i++) E.createRenderEffect(() => s() + i, () => {});
  return i => { set(i + 1); E.flush(); };
}, 2000);
await bench("diamond20", () => {
  const [s, set] = E.createSignal(0);
  const ms = fan(20, (_, i) => E.createMemo(() => s() * i));
  const sum = E.createMemo(() => ms.reduce((a, m) => a + m(), 0));
  E.createRenderEffect(sum, () => {});
  return i => { set(i + 1); E.flush(); };
}, 5000);
await bench("diamonds", () => {
  // 10 layers of 10 memos, each reading the whole layer below
  const [s, set] = E.createSignal(0);
  let layer = [s];
  for (let d = 0; d < 10; d++) { const below = layer; layer = fan(10, (_, i) => E.createMemo(() => below.reduce((a, m) => a + m(), i))); }
  for (const m of layer) E.createRenderEffect(m, () => {});
  return i => { set(i + 1); E.flush(); };
}, 1000);
for (const w of [100, 1000])
  await bench(`wide${w}`, () => {
    const sigs = fan(w, () => E.createSignal(0));
    E.createRenderEffect(() => { let t = 0; for (const [g] of sigs) t += g(); return t; }, () => {});
    return i => { sigs[0][1](i + 1); E.flush(); };
  }, w >= 500 ? 200 : 1000);
await bench("churn50", () => {
  // the dependency list changes every update: 50 inputs from A or from B
  const [c, setC] = E.createSignal(true);
  const A = fan(50, () => E.createSignal(1)), B = fan(50, () => E.createSignal(2));
  E.createRenderEffect(() => { let t = 0; for (const [g] of c() ? A : B) t += g(); return t; }, () => {});
  return i => { setC(i % 2 === 0); E.flush(); };
}, 2000);
await bench("branch", () => {
  // an owner replaces its child effect every update
  const [c, setC] = E.createSignal(true); const [x] = E.createSignal(1);
  E.createMemo(() => { if (c()) E.createRenderEffect(() => x(), () => {}); else E.createRenderEffect(() => -x(), () => {}); });
  return i => { setC(i % 2 === 0); E.flush(); };
}, 5000);
await bench("rows100", () => {
  // an owner creates 100 child memos+effects each run (structural churn)
  const [c, setC] = E.createSignal(0);
  E.createRenderEffect(() => { const v = c(); for (let i = 0; i < 100; i++) { const m = E.createMemo(() => v + i); E.createRenderEffect(m, () => {}); } }, () => {});
  return i => { setC(i + 1); E.flush(); };
}, 500);
await bench("zombie100", () => {
  // children read what their owner reads: the owner disposes them, they never run
  const [s, set] = E.createSignal(0);
  E.createRenderEffect(() => { s(); for (let i = 0; i < 100; i++) E.createRenderEffect(() => s() + i, () => {}); }, () => {});
  return i => { set(i + 1); E.flush(); };
}, 500);
await bench("held100", () => {
  // repeated updates while held: 100 memos read a held x and an unheld u; u is written
  const [x, setX] = E.createSignal(0), [u, setU] = E.createSignal(0);
  const q = E.createMemo(() => (x() ? new Promise(() => {}) : 0));
  E.createRenderEffect(q, () => {});
  for (let i = 0; i < 100; i++) { const m = E.createMemo(() => x() + u() + i); E.createRenderEffect(m, () => {}); }
  E.flush();
  const t = E.action(); t.run(() => setX(1)); E.flush();
  return i => { setU(i + 1); E.flush(); };
}, 1000);
await bench("park100", () => {
  // diverge and come back each update: 100 memos park on a held write that nets away
  const [x, setX] = E.createSignal(0);
  for (let i = 0; i < 100; i++) { const m = E.createMemo(() => x() + i); E.createRenderEffect(m, () => {}); }
  const q = E.createMemo(() => (x() ? new Promise(() => {}) : 0));
  E.createRenderEffect(q, () => {});
  E.flush();
  // async: a generator action (main) resumes its body only after microtasks, so each step
  // waits for it before flushing; every engine pays the same hops
  return async () => {
    const t = E.action();
    t.run(() => setX(1)); await hop(); E.flush();
    t.run(() => setX(0)); await hop(); E.flush();
    t.end(); await hop(); E.flush();
    if (CHECK && !(t.done === undefined || t.done)) throw new Error("park100: action did not finish");
  };
}, 1000);
