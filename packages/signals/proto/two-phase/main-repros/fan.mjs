const M = await import(process.argv[2]); const { createRenderEffect, createRoot, createSignal, flush } = M;
const [s, set] = createSignal(0); createRoot(() => { for (let k = 0; k < 1000; k++) createRenderEffect(s, () => {}); }); flush(); let i = 0;
const t0 = performance.now(); for (let n = 0; n < 20000; n++) { set(++i); flush(); } console.log(Math.round(performance.now() - t0));
