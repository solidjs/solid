const M = await import(process.argv[2]);
const { createMemo, createRenderEffect, createRoot, createSignal, flush } = M; const out = {};
{ const [s, set] = createSignal(0); createRoot(() => { for (let k = 0; k < 1000; k++) createRenderEffect(s, () => {}); }); flush(); let i = 0; out.fan = () => { set(++i); flush(); }; }
{ const sigs = []; createRoot(() => { for (let k = 0; k < 1000; k++) { const [s, set] = createSignal(0); sigs.push(set); createRenderEffect(s, () => {}); } }); flush(); let i = 0; out.batch = () => { i++; for (const set of sigs) set(i); flush(); }; }
{ const [s, set] = createSignal(0); createRoot(() => { const m = createMemo(() => s() * 2); createRenderEffect(m, () => {}); }); flush(); let i = 0; out.chain = () => { set(++i); flush(); }; }
const r = {};
for (const [k, fn] of Object.entries(out)) { for (let w = 0; w < 2000; w++) fn(); const xs = []; for (let b = 0; b < 15; b++) { const t0 = performance.now(); let n = 0; while (performance.now() - t0 < 100) { fn(); n++; } xs.push(n / ((performance.now() - t0) / 1000)); } xs.sort((a, b) => a - b); r[k] = xs[xs.length - 1]; }
console.log(JSON.stringify(r));
