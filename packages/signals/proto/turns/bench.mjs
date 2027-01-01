// Early measurements. usage: node --expose-gc --max-semi-space-size=256 bench.mjs [path-or-package of a baseline]
// The baseline is a production bundle of @solidjs/signals (current main built with the harness's build.sh), same script, same machine.
import { createEngine } from "./engine.mjs";
const never = () => new Promise(() => {});
const impls = { prototype: () => createEngine() };
if (process.env.BOTH) impls["prototype, no fast pass"] = () => createEngine({ fastPath: false });
if (process.argv[2]) { const m = await import(process.argv[2]); impls.baseline = () => ({ ...m, createEffect: m.createRenderEffect }); }

async function measure(name, build, rounds) {
  const out = {};
  for (const [label, make] of Object.entries(impls)) {
    const t = make(); let step;
    t.createRoot(() => { step = build(t); });
    t.flush(); await new Promise(r => setTimeout(r, 5)); t.flush();
    for (let i = 0; i < 300; i++) step(i);            // warm up
    globalThis.gc && globalThis.gc();
    const h0 = process.memoryUsage().heapUsed, t0 = performance.now();
    for (let i = 0; i < rounds; i++) step(i);
    const ms = performance.now() - t0, bytes = process.memoryUsage().heapUsed - h0;
    out[label] = { "µs/update": +(ms * 1000 / rounds).toFixed(2), "bytes/update": globalThis.gc ? Math.max(0, Math.round(bytes / rounds)) : "n/a" };
  }
  console.log(name); console.table(out);
}
const chain = n => t => { // one signal, n memos in a line, one effect
  const [s, set] = t.createSignal(0); let m = s;
  for (let i = 0; i < n; i++) { const p = m; m = t.createMemo(() => p() + 1); }
  t.createEffect(m, () => {});
  return i => { set(i + 1); t.flush(); };
};
const fan = n => t => { // one signal, n memos each with an effect
  const [s, set] = t.createSignal(0);
  for (let i = 0; i < n; i++) t.createEffect(t.createMemo(() => s() + i), () => {});
  return i => { set(i + 1); t.flush(); };
};
const diamond = n => t => { // one signal, n memos, one memo summing them, one effect
  const [s, set] = t.createSignal(0); const ms = [];
  for (let i = 0; i < n; i++) ms.push(t.createMemo(() => s() + i));
  t.createEffect(t.createMemo(() => { let x = 0; for (const m of ms) x += m(); return x; }), () => {});
  return i => { set(i + 1); t.flush(); };
};
const cells = n => t => { // n independent signal -> memo -> effect; one write per update
  const sets = [];
  for (let i = 0; i < n; i++) { const [s, set] = t.createSignal(0); t.createEffect(t.createMemo(() => s() * 2), () => {}); sets.push(set); }
  return i => { sets[i % n](i + 1); t.flush(); };
};
// k changes wait on requests that never answer; then time writes that have nothing to do with them
const unrelated = k => t => {
  const holds = [];
  for (let i = 0; i < k; i++) { const [q, setQ] = t.createSignal(0); t.createEffect(t.createMemo(() => (q() ? never() : 0)), () => {}); holds.push(setQ); }
  const [s, set] = t.createSignal(0); t.createEffect(t.createMemo(() => s() * 2), () => {});
  let started = false;
  return i => { if (!started) { started = true; for (const h of holds) { h(1); t.flush(); } } set(i + 1); t.flush(); };
};

// optimism present but unused: every cell also has an optimistic signal that is read on screen and never written
const cellsOpt = n => t => {
  const sets = [];
  for (let i = 0; i < n; i++) { const [s, set] = t.createSignal(0); const [o] = t.createOptimistic(0); t.createEffect(t.createMemo(() => s() * 2 + o()), () => {}); sets.push(set); }
  return i => { sets[i % n](i + 1); t.flush(); };
};
// the write decides which content exists: a render effect that builds a memo and an effect each time it runs
const content = n => t => {
  const sets = [];
  for (let i = 0; i < n; i++) { const [s, set] = t.createSignal(0); t.createRenderEffect(() => { const v = s(); const m = t.createMemo(() => v + 1); t.createEffect(m, () => {}); return v; }, () => {}); sets.push(set); }
  return i => { sets[i % n](i + 1); t.flush(); };
};
// one write feeds n plain memos and one render effect that builds content
const mixed = n => t => {
  const [s, set] = t.createSignal(0);
  for (let i = 0; i < n; i++) t.createEffect(t.createMemo(() => s() + i), () => {});
  t.createRenderEffect(() => { const v = s(); t.createEffect(t.createMemo(() => v + 1), () => {}); return v; }, () => {});
  return i => { set(i + 1); t.flush(); };
};
// a memo that asked once (its request answered long ago) sits beneath the write with n plain memos
const onceAsync = n => t => {
  const [s, set] = t.createSignal(0); const [k] = t.createSignal(1);
  const a = t.createMemo(() => Promise.resolve(k()));
  for (let i = 0; i < n; i++) t.createEffect(t.createMemo(() => s() + i), () => {});
  t.createEffect(t.createMemo(() => s() + a()), () => {});
  return i => { set(i + 1); t.flush(); };
};
await measure("line of 1000 memos", chain(1000), 2000);
await measure("1000 memos with an effect each, one write", fan(1000), 2000);
await measure("1000 memos into one sum", diamond(1000), 2000);
await measure("1000 separate cells, one write per update", cells(1000), 200000);
await measure("1000 separate cells, each also reading an unused optimistic signal", cellsOpt(1000), 200000);
await measure("1000 pieces of content, one rebuilt per update", content(1000), 100000);
await measure("1000 memos and one content-building render effect under one write", mixed(1000), 2000);
await new Promise(r => setTimeout(r, 10));
await measure("1000 memos beside a memo whose request was answered earlier", onceAsync(1000), 2000);
for (const k of [0, 10, 100, 1000]) await measure(`unrelated write while ${k} changes wait`, unrelated(k), 100000);
