// Sync bench, same shapes for main (@solidjs/signals bundle) and the prototype builds.
const file = process.argv[2];
const E = await import(file);
const root = E.createRoot ? f => E.createRoot(f) : f => f();
const effect = (fn) => E.createRenderEffect(fn, () => {});
function bench(name, setup, iters) {
  let run;
  root(() => (run = setup()));
  E.flush();
  for (let i = 0; i < 300; i++) run(i);
  const t = performance.now();
  for (let i = 0; i < iters; i++) run(i);
  return `${name} ${((performance.now() - t) / iters * 1000).toFixed(1)}`;
}
const out = [];
out.push(bench("chain100", () => {
  const [s, set] = E.createSignal(0); let m = s;
  for (let i = 0; i < 100; i++) { const p = m; m = E.createMemo(() => p() + 1); }
  effect(m);
  return i => { set(i + 1); E.flush(); };
}, 3000));
out.push(bench("fan100", () => {
  const [s, set] = E.createSignal(0);
  for (let i = 0; i < 100; i++) { const m = E.createMemo(() => s() + i); effect(m); }
  return i => { set(i + 1); E.flush(); };
}, 3000));
out.push(bench("diamond20", () => {
  const [s, set] = E.createSignal(0);
  const ms = []; for (let i = 0; i < 20; i++) ms.push(E.createMemo(() => s() * i));
  const sum = E.createMemo(() => ms.reduce((a, m) => a + m(), 0));
  effect(sum);
  return i => { set(i + 1); E.flush(); };
}, 5000));
out.push(bench("branch20 (zombie-heavy replace)", () => {
  const [c, setC] = E.createSignal(true); const [x, setX] = E.createSignal(1);
  effect(() => {
    const on = c();
    for (let k = 0; k < 20; k++) {
      const m = E.createMemo(() => (on ? x() + k : -x() - k));
      effect(m);
    }
    return on;
  });
  return i => { setC(i % 2 === 0); E.flush(); setX(i); E.flush(); };
}, 3000));
console.log(file.padEnd(14), out.join(" | "), "(us/iter)");
