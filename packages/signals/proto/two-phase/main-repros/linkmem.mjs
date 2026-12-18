const E = await import(process.argv[2]);
const N = 200000;
const sigs = Array.from({ length: N }, () => E.createSignal(0)[0]);
gc(); const before = process.memoryUsage().heapUsed;
let dispose;
E.createRoot(d => { dispose = d; for (let k = 0; k < 4; k++) E.createRenderEffect(() => { let s = 0; for (let i = k; i < N; i += 4) s += sigs[i](); return s; }, () => {}); });
E.flush(); gc();
const after = process.memoryUsage().heapUsed;
console.log(process.argv[2].split("/").pop(), "bytes/link", ((after - before) / N).toFixed(2));
