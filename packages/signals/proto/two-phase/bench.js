const file = process.argv[2];
const E = await import(file);
function bench(name, setup, iters) {
  const run = setup();
  for (let i = 0; i < 200; i++) run(i);
  const t = performance.now();
  for (let i = 0; i < iters; i++) run(i);
  return [name, ((performance.now() - t) / iters * 1000).toFixed(2) + "us"];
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
console.log(file, out.map(x => x.join(" ")).join("  "));
