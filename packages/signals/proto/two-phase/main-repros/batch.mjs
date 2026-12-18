const M = await import(process.argv[2]); const { createRenderEffect, createRoot, createSignal, flush } = M;
const sigs = []; createRoot(() => { for (let k = 0; k < 1000; k++) { const [s, set] = createSignal(0); sigs.push(set); createRenderEffect(s, () => {}); } }); flush(); let i = 0;
const t0 = performance.now(); for (let n = 0; n < 15000; n++) { i++; for (const set of sigs) set(i); flush(); } console.log(Math.round(performance.now() - t0));
