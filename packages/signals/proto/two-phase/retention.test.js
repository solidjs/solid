// Retention: after a root is disposed and the engine is idle, nothing the engine
// keeps (read buffer, pooled pass records, group/heap/scheduler state) holds the
// graph. Payloads are tracked with WeakRefs; run with --expose-gc.
import { fresh, tick, eq, summary } from "./harness.js";
if (!globalThis.gc) throw new Error("run with node --expose-gc");
async function collected(refs) {
  for (let i = 0; i < 4; i++) globalThis.gc(), await tick();
  return refs.filter(r => r.deref() !== undefined).length;
}
const T = {};
const test = (n, f) => (T[n] = f);
const payload = refs => { const o = { big: new Array(10).fill(0) }; refs.push(new WeakRef(o)); return o; };

test("effect reading 1,000 signals, root disposed", async E => {
  const refs = [];
  const dispose = E.createRoot(d => {
    const sigs = Array.from({ length: 1000 }, () => E.createSignal(payload(refs)));
    E.createRenderEffect(() => sigs.reduce((a, [g]) => a + (g().big ? 1 : 0), 0), () => {});
    return d;
  });
  E.flush();
  dispose();
  E.flush();
  eq("payloads retained", await collected(refs), 0);
});
test("memo chain read by an effect, updated, then disposed", async E => {
  const refs = [];
  let set;
  const dispose = E.createRoot(d => {
    const [s, st] = E.createSignal(payload(refs)); set = st;
    let m = s;
    for (let i = 0; i < 50; i++) { const p = m; m = E.createMemo(() => p()); }
    E.createRenderEffect(m, () => {});
    return d;
  });
  E.flush();
  for (let i = 0; i < 5; i++) set(payload(refs)), E.flush();
  set = null;
  dispose();
  E.flush();
  eq("payloads retained", await collected(refs), 0);
});
test("disposed while a question is out", async E => {
  const refs = [];
  let resolve;
  const dispose = E.createRoot(d => {
    const [s] = E.createSignal(payload(refs));
    const q = E.createMemo(() => { const v = s(); return new Promise(r => (resolve = () => r(v))); });
    E.createRenderEffect(q, () => {});
    return d;
  });
  E.flush();
  dispose();
  E.flush();
  resolve(); resolve = null;
  await tick();
  E.flush();
  eq("payloads retained", await collected(refs), 0);
});
test("held write landed, then disposed", async E => {
  const refs = [];
  let set, answer;
  const dispose = E.createRoot(d => {
    const [s, st] = E.createSignal(payload(refs)); set = st;
    const q = E.createMemo(() => { const v = s(); return new Promise(r => (answer = () => r(v))); });
    const m = E.createMemo(() => s().big.length);
    E.createRenderEffect(q, () => {});
    E.createRenderEffect(m, () => {});
    return d;
  });
  E.flush();
  answer(); await tick(); E.flush();
  const t = E.action();
  t.run(() => set(payload(refs)));
  E.flush();
  answer(); answer = null; await tick(); E.flush();
  t.end(); E.flush(); await tick(); E.flush();
  set = null;
  dispose();
  E.flush();
  eq("payloads retained", await collected(refs), 0);
});
test("read from outside (fresh) of a released memo", async E => {
  const refs = [];
  let read;
  const dispose = E.createRoot(d => {
    const [s] = E.createSignal(payload(refs));
    const m = E.createMemo(() => s());
    const [show, setShow] = E.createSignal(true);
    E.createRenderEffect(() => (show() ? m() : null), () => {});
    E.flush();
    setShow(false); E.flush(); // m released
    m(); // computed from outside, not cached
    return d;
  });
  dispose();
  E.flush();
  eq("payloads retained", await collected(refs), 0);
});

const only = process.argv[2];
for (const [name, f] of Object.entries(T)) {
  if (only && !name.includes(only)) continue;
  console.log(name);
  const E = await fresh(process.env.ENGINE || "./engine.js");
  try { await f(E); } catch (e) { eq("threw", String(e.stack || e).split("\n").slice(0, 2).join(" / "), null); }
}
summary();
