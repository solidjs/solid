// Walk cost: unrelated-verdict shape; the shown binding reads a chain of N memos
// over `label` (validated, walk visits the chain), K such effects. node scale.mjs <bundle> N K
const [B, N = "100", K = "1"] = process.argv.slice(2);
const E = await import(B);
const st = { visits: 0, walks: 0 };
globalThis.__walk = first => (st.visits++, first && st.walks++);
const tick = () => new Promise(r => setTimeout(r, 0));
const now = async () => { E.flush(); for (let i = 0; i < 3; i++) await tick(), E.flush(); };
const [x, setX] = E.createSignal(0), [label, setLabel] = E.createSignal("L");
let res;
const m = E.createMemo(() => (x() ? new Promise(r => (res = r)) : "a0"));
const shown = [];
E.createRoot(() => {
  for (let k = 0; k < +K; k++) {
    let c = label;
    for (let i = 0; i < +N; i++) { const p = c; c = E.createMemo(() => p() + ""); }
    const top = c;
    E.createRenderEffect(() => (x() ? top() : "idle:" + label()), v => (shown[k] = v));
  }
  E.createRenderEffect(() => (x() ? m() : "b"), () => {});
  const vm = E.createMemo(() => "v" + E.isPending(x)); E.createRenderEffect(vm, () => {});
});
await now();
setX(1); await now();
setLabel("L2"); await now();
const t0 = performance.now();
res("a1"); await now();
const t1 = performance.now();
await now();
console.log(JSON.stringify({ N: +N, K: +K, shown: shown[0], ...st, landMs: +(t1 - t0).toFixed(3) }));
