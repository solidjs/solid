// Retained heap per unit, measured the same way for any engine with main's signatures.
//   node --expose-gc mem/measure.mjs [path to engine index.js]      (default: the prototype through its adapter)
// Each case runs in this one process after a warm-up; heap is read after several forced collections.
const S = await import(process.argv[2] || "../adapter/index.js");
const { createRoot, createSignal, createMemo, createRenderEffect, onCleanup, flush } = S;
const N = +process.env.N || 20000;
const heap = () => { for (let i = 0; i < 6; i++) gc(); return process.memoryUsage().heapUsed; };
const never = () => new Promise(() => {});
const tick = async () => { for (let i = 0; i < 3; i++) { await new Promise(r => setTimeout(r, 0)); flush(); } };
const out = {};
async function measure(name, build, after) {
  for (let warm = 0; warm < 2; warm++) { // the second round is the one reported
    createRoot(d => { createRenderEffect(() => 1, () => {}); return d; })(); flush(); // (so that nothing of the previous case is still referenced as 'the last root')
    const keep = []; const h0 = heap();
    const dispose = createRoot(d => { build(keep); return d; });
    flush(); await tick();
    if (after) { await after(keep); await tick(); }
    const h1 = heap();
    dispose(); flush(); await tick();
    const h2 = heap();       // handles to the signals are still held by `keep`
    keep.length = 0;
    const h3 = heap();
    if (warm) out[name] = { live: Math.round((h1 - h0) / N), disposedButReferenced: Math.round((h2 - h0) / N), released: Math.round((h3 - h0) / N) };
  }
}
await measure("signal", keep => { for (let i = 0; i < N; i++) keep.push(createSignal(i)); });
await measure("memo over one signal (read by nothing)", keep => { const [s] = createSignal(0); keep.push(s); for (let i = 0; i < N; i++) keep.push(createMemo(() => s() + i)); });
await measure("render effect over one signal", keep => { const [s] = createSignal(0); keep.push(s); for (let i = 0; i < N; i++) createRenderEffect(() => s() + i, () => {}); });
await measure("memo + render effect reading it", keep => { const [s] = createSignal(0); keep.push(s); for (let i = 0; i < N; i++) { const m = createMemo(() => s() + i); createRenderEffect(m, () => {}); } });
await measure("owned subtree (effect owning 1 memo, 2 render effects, 1 cleanup)", keep => {
  const [s] = createSignal(0); keep.push(s);
  for (let i = 0; i < N; i++) createRenderEffect(() => { const m = createMemo(() => s() + i); createRenderEffect(m, () => {}); createRenderEffect(() => s(), () => {}); onCleanup(() => {}); return i; }, () => {});
});
// A request that never answers, with nothing on screen consuming it: after the write the old screen stays and the
// request carries on by itself (D-3). What does each such memo retain, and is it released with its root?
await measure("never-answering memo, unconsumed, after a write to its source", keep => {
  const [s, set] = createSignal(0); keep.push(s, set);
  for (let i = 0; i < N; i++) keep.push(createMemo(() => (s() === 0 ? i : never())));
  createRenderEffect(() => s(), () => {});
}, async keep => { for (let i = 2; i < keep.length; i++) { try { keep[i](); } catch {} } keep[1](1); flush(); });
// The same consumed by a render effect each: one held change.
await measure("never-answering memo, consumed (held), after a write to its source", keep => {
  const [s, set] = createSignal(0); keep.push(s, set);
  for (let i = 0; i < N; i++) { const m = createMemo(() => (s() === 0 ? i : never())); createRenderEffect(m, () => {}); }
}, async keep => { keep[1](1); flush(); });
// One never-answering request asked again and again: does anything grow with the number of superseded requests?
{
  let set; const K = 20000;
  const dispose = createRoot(d => { const [s, st] = createSignal(0); set = st; const m = createMemo(() => (s() === 0 ? 0 : never())); createRenderEffect(m, () => {}); return d; });
  flush(); await tick();
  for (let i = 1; i <= 100; i++) { set(i); flush(); } await tick();
  const h0 = heap();
  for (let i = 101; i <= 100 + K; i++) { set(i); flush(); if (i % 500 === 0) await tick(); }
  await tick();
  out["per superseded never-answering request (same memo, " + K + " writes)"] = { live: Math.round((heap() - h0) / K) };
  dispose(); set = null;
}
// Roots created and disposed: nothing may remain.
{
  const h0 = heap();
  for (let r = 0; r < 200; r++) {
    const dispose = createRoot(d => { const [s, set] = createSignal(0); for (let i = 0; i < 100; i++) { const m = createMemo(() => (s() === 0 ? i : never())); createRenderEffect(m, () => {}); } queueMicrotask(() => {}); d.set = set; return d; });
    flush(); dispose.set(1); flush(); await tick(); dispose(); flush();
  }
  await tick();
  out["200 roots of 100 held never-answering requests, each disposed: bytes left per root"] = { released: Math.round((heap() - h0) / 200) };
}
console.log(JSON.stringify(out, null, 1));
