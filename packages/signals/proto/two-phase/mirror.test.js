// A mirror kept by a display landing (v39) is the frame only for held readers and
// only while they hold: after quiescence no pending value survives without a hold,
// whatever ended the justification (landing, netting, reader disposal, branch change).
// Object identity, not equality: a reader made later gets the committed object.
import { fresh, tick, eq, summary, view, runGrouped, server } from "./harness.js";
const T = {};
const test = (n, f) => (T[n] = f);
const settle = async E => { for (let i = 0; i < 4; i++) await tick(), E.flush(); };
const gc = async () => { for (let i = 0; i < 4; i++) globalThis.gc?.(), await tick(); };

function build(E, opts = {}) {
  const [id, set] = E.createSignal(0, "id");
  const [on, setOn] = E.createSignal(true, "on");
  const v = E.createMemo(() => ({ pending: E.isPending(id) }), "v");
  const q = server("q");
  const m = E.createMemo(() => (on() ? (opts.async ? q(`${id()}/${v().pending}`) : `${id()}/${v().pending}`) : "off"), "m");
  let dispose;
  E.createRoot(d => { dispose = d; view(E, [() => m(), () => id()], vs => vs.join(" "), () => {}); });
  E.flush();
  return { id, set, setOn, v, q, dispose };
}
const sameAsNewReader = (E, v) => { const copy = E.createMemo(() => v(), "copy"); E.flush(); return copy() === v(); };

test("netted action (reviewer's case)", async E => {
  const g = build(E);
  const a = E.action();
  for (const x of [1, 0]) a.run(() => g.set(x)), E.flush();
  a.end();
  await settle(E);
  eq("new reader gets the committed object", sameAsNewReader(E, g.v), true);
});
test("held write lands with an async reader", async E => {
  const g = build(E, { async: true });
  await g.q.answer("0/false", "A0");
  const a = E.action();
  a.run(() => g.set(1));
  E.flush();
  await settle(E);
  eq("while held, a new unheld reader gets the committed object", sameAsNewReader(E, g.v), true);
  for (const k of [...new Set(g.q.outstanding())]) await g.q.answer(k, "A:" + k);
  a.end();
  await settle(E);
  eq("after landing", sameAsNewReader(E, g.v), true);
});
test("reader disposed while the action holds", async E => {
  const g = build(E, { async: true });
  await g.q.answer("0/false", "A0");
  const a = E.action();
  a.run(() => g.set(1));
  E.flush();
  await settle(E);
  for (const k of [...new Set(g.q.outstanding())]) await g.q.answer(k, "A:" + k);
  await settle(E);
  g.dispose();
  await settle(E);
  eq("mirror ended with its reader", sameAsNewReader(E, g.v), true);
  a.end();
  await settle(E);
  eq("after the action", sameAsNewReader(E, g.v), true);
});
test("reader branches away while the action holds", async E => {
  const g = build(E, { async: true });
  await g.q.answer("0/false", "A0");
  const a = E.action();
  a.run(() => g.set(1));
  E.flush();
  await settle(E);
  for (const k of [...new Set(g.q.outstanding())]) await g.q.answer(k, "A:" + k);
  await settle(E);
  g.setOn(false);
  await settle(E);
  a.end();
  await settle(E);
  eq("after the action", sameAsNewReader(E, g.v), true);
});
test("old object collected after quiescence", async E => {
  const g = build(E);
  const first = new WeakRef(E.untrack(() => g.v()));
  const a = E.action();
  for (const x of [1, 0]) a.run(() => g.set(x)), E.flush();
  a.end();
  await settle(E);
  g.set(5); E.flush(); g.set(0); E.flush(); // the committed object moves on
  await gc();
  if (globalThis.gc) eq("first object released", first.deref() === undefined || first.deref() === E.untrack(() => g.v()), true);
});

const only = process.argv[2];
if (process.env.GROUPED) await runGrouped(T, process.env.ENGINE || "./engine.js", only);
else
  for (const [name, f] of Object.entries(T)) {
    if (only && !name.includes(only)) continue;
    console.log(name);
    const E = await fresh(process.env.ENGINE || "./engine.js");
    try { await f(E); } catch (e) { eq("threw", String(e.stack || e).split("\n").slice(0, 2).join(" / "), null); }
  }
summary();
