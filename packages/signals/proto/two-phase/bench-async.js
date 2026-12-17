// Sync updates while unrelated async is outstanding. Same graphs as bench.js;
// before timing, an unrelated async memo is asked and never answered
// ("flight"), or an action holds a write read by an unanswered async memo ("hold").
const file = process.argv[2], mode = process.argv[3] || "none";
const E = await import(file);
function outstanding() {
  if (mode === "none") return;
  const [k, setK] = E.createSignal(0, "k");
  const m = E.createMemo(() => (k() ? new Promise(() => {}) : 0), "far");
  E.createRenderEffect(m, () => {});
  E.flush();
  if (mode === "deep") {
    // the outstanding question reaches its render effect through 100 memos
    let x = m;
    for (let i = 0; i < 100; i++) { const p = x; x = E.createMemo(() => p(), "d" + i); }
    E.createRenderEffect(x, () => {});
    E.flush();
  }
  if (mode === "flight" || mode === "deep") setK(1), E.flush();
  else { const t = E.action(); t.run(() => setK(1)); E.flush(); }
}
function bench(name, setup, iters) {
  const run = setup();
  outstanding();
  for (let i = 0; i < 200; i++) run(i);
  let best = Infinity; // min of 15 batches: the machine is shared and noisy
  for (let b = 0; b < 15; b++) {
    const t = performance.now();
    for (let i = 0; i < iters / 5; i++) run(i);
    best = Math.min(best, (performance.now() - t) / (iters / 5));
  }
  return [name, (best * 1000).toFixed(2) + "us"];
}
const out = [];
out.push(bench("chain100", () => {
  const [s, set] = E.createSignal(0); let m = s;
  for (let i = 0; i < 100; i++) { const p = m; m = E.createMemo(() => p() + 1); }
  E.createRenderEffect(m, () => {});
  return i => { set(i + 1); E.flush(); };
}, 2000));
out.push(bench("fan100", () => {
  const [s, set] = E.createSignal(0);
  for (let i = 0; i < 100; i++) { const m = E.createMemo(() => s() + i); E.createRenderEffect(m, () => {}); }
  return i => { set(i + 1); E.flush(); };
}, 2000));
out.push(bench("effects100", () => {
  const [s, set] = E.createSignal(0);
  for (let i = 0; i < 100; i++) E.createRenderEffect(() => s() + i, () => {});
  return i => { set(i + 1); E.flush(); };
}, 2000));
out.push(bench("diamond", () => {
  const [s, set] = E.createSignal(0);
  const ms = []; for (let i = 0; i < 20; i++) ms.push(E.createMemo(() => s() * i));
  const sum = E.createMemo(() => ms.reduce((a, m) => a + m(), 0));
  E.createRenderEffect(sum, () => {});
  return i => { set(i + 1); E.flush(); };
}, 5000));
out.push(bench("branch", () => {
  const [c, setC] = E.createSignal(true); const [x] = E.createSignal(1);
  E.createMemo(() => { if (c()) E.createRenderEffect(() => x(), () => {}); else E.createRenderEffect(() => -x(), () => {}); });
  return i => { setC(i % 2 === 0); E.flush(); };
}, 5000));
for (const w of [100, 500, 1000])
  out.push(bench(`wide${w}`, () => {
    // one effect reading w inputs, one of them written: its dependency list is stable
    const sigs = Array.from({ length: w }, () => E.createSignal(0));
    E.createRenderEffect(() => { let t = 0; for (const [g] of sigs) t += g(); return t; }, () => {});
    return i => { sigs[0][1](i + 1); E.flush(); };
  }, w >= 500 ? 200 : 1000));
console.log(file, mode, out.map(x => x.join(" ")).join("  "));
