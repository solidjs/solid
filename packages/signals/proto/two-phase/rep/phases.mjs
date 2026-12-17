// One engine instance: a sync bench measured before any async, while an unrelated
// question is out, after it settled, out again, settled again.
// node --expose-gc rep/phases.mjs <engine> <bench>
const [file, which = "wide1000"] = process.argv.slice(2);
const E = await import(file);
if (E.stats) E.stats.names = false;
const tick = () => new Promise(r => setTimeout(r, 0));
const fan = (w, f) => Array.from({ length: w }, f);
const B = {
  wide1000() { const sigs = fan(1000, () => E.createSignal(0)); E.createRenderEffect(() => { let t = 0; for (const [g] of sigs) t += g(); return t; }, () => {}); return i => { sigs[0][1](i + 1); E.flush(); }; },
  chain100() { const [s, set] = E.createSignal(0); let m = s; for (let i = 0; i < 100; i++) { const p = m; m = E.createMemo(() => p() + 1); } E.createRenderEffect(m, () => {}); return i => { set(i + 1); E.flush(); }; },
  diamonds() { const [s, set] = E.createSignal(0); let layer = [s]; for (let d = 0; d < 10; d++) { const below = layer; layer = fan(10, (_, i) => E.createMemo(() => below.reduce((a, m) => a + m(), i))); } for (const m of layer) E.createRenderEffect(m, () => {}); return i => { set(i + 1); E.flush(); }; },
  effects100() { const [s, set] = E.createSignal(0); for (let i = 0; i < 100; i++) E.createRenderEffect(() => s() + i, () => {}); return i => { set(i + 1); E.flush(); }; }
};
let run;
E.createRoot(() => (run = B[which]()));
const [k, setK] = E.createSignal(0);
let answer = null;
const q = E.createMemo(() => (k() ? new Promise(r => (answer = r)) : 0));
E.createRenderEffect(q, () => {});
E.flush();
let i = 0;
function time() {
  for (let j = 0; j < 300; j++) run(i++);
  let best = Infinity;
  for (let b = 0; b < 15; b++) { const t = performance.now(); for (let j = 0; j < 100; j++) run(i++); best = Math.min(best, (performance.now() - t) / 100); }
  return (best * 1000).toFixed(1);
}
const out = [];
out.push(["never", time()]);
setK(1); E.flush(); out.push(["pending", time()]);
answer(5); await tick(); E.flush(); out.push(["settled", time()]);
setK(2); E.flush(); out.push(["pending2", time()]);
answer(6); await tick(); E.flush(); out.push(["settled2", time()]);
console.log(which.padEnd(10), out.map(([a, b]) => `${a} ${b}`).join("  "));
