// Writes made while a hold commits (cleanups run by the landing): the written
// signal and everything derived from it commit together (F-1), whatever path
// the commit step took (landing, keep of an unchanged value, a child disposed,
// an effect applying its frame), with or without other holds open.
import { fresh, tick, eq, summary } from "./harness.js";
const T = {};
const test = (n, f) => (T[n] = f);
const settle = async E => { for (let i = 0; i < 3; i++) E.flush(), await tick(); };
const last = log => log[log.length - 1];
// every logged screen of [shown x, derived 2x] is consistent

function graph(E, cleanupIn) {
  const log = [];
  const [s, set] = E.createSignal(0);
  const [x, setX] = E.createSignal(0, "x");
  const a = cleanupIn(E, s, setX);
  const b = E.createMemo(() => x() * 2, "b");
  E.createRenderEffect(() => [a(), x(), b()], v => log.push(v));
  return { log, set, x };
}
const memoCleanup = (E, s, setX) => E.createMemo(() => { const v = s(); E.onCleanup(() => setX(v + 1)); return v; }, "a");
const equalMemoCleanup = (E, s, setX) => E.createMemo(() => { const v = s(); E.onCleanup(() => setX(v + 1)); return 0; }, "a");
const childCleanup = (E, s, setX) => E.createMemo(() => { const v = s(); E.createMemo(() => { E.onCleanup(() => setX(v + 1)); return v; }); return v; }, "a");
const effectCleanup = (E, s, setX) => { E.createRenderEffect(() => { const v = s(); E.onCleanup(() => setX(v + 1)); return v; }, () => {}); return s; };
const unrelatedFlight = E => {
  const [k, setK] = E.createSignal(0);
  const m = E.createMemo(() => (k() ? new Promise(() => {}) : 0));
  E.createRenderEffect(m, () => {});
  E.flush();
  setK(1);
  E.flush();
};
for (const [name, build] of Object.entries({ memoCleanup, equalMemoCleanup, childCleanup, effectCleanup }))
  for (const flight of [false, true])
    test(`${name}${flight ? " (unrelated question out)" : ""}`, async E => {
      if (flight) unrelatedFlight(E);
      const g = graph(E, build);
      E.flush();
      g.set(1);
      await settle(E);
      eq("x committed", g.x(), 1);
      eq("last screen", JSON.stringify(last(g.log).slice(1)), "[1,2]");
      eq("no torn screen", JSON.stringify(g.log.filter(v => v[2] !== v[1] * 2)), "[]");
    });

test("cleanup write nobody reads commits", async E => {
  const [s, set] = E.createSignal(0);
  const [y, setY] = E.createSignal(0, "y");
  const a = E.createMemo(() => { const v = s(); E.onCleanup(() => setY(v + 1)); return v; }, "a");
  E.createRenderEffect(a, () => {});
  E.flush();
  set(1);
  E.flush();
  eq("y committed after the flush", y(), 1);
});
test("cleanup write to a signal an open action holds joins that action", async E => {
  const log = [];
  const [s, set] = E.createSignal(0);
  const [x, setX] = E.createSignal(0, "x");
  const a = E.createMemo(() => { const v = s(); E.onCleanup(() => setX(10 + v)); return v; }, "a");
  const b = E.createMemo(() => x() * 2, "b");
  E.createRenderEffect(() => [a(), x(), b()], v => log.push(v));
  E.flush();
  const t = E.action();
  t.run(() => setX(5));
  E.flush();
  eq("held write not shown", JSON.stringify(last(log)), "[0,0,0]");
  set(1);
  await settle(E);
  eq("no torn screen", JSON.stringify(log.filter(v => v[2] !== v[1] * 2)), "[]");
  t.end();
  await settle(E);
  eq("after the action", JSON.stringify(last(log).slice(1)), JSON.stringify([x(), x() * 2]));
});
test("cleanup write while a guess lands", async E => {
  const log = [];
  const [s, set] = E.createSignal(0);
  const o = E.createSignal(0, "o");
  const [x, setX] = E.createSignal(0, "x");
  const a = E.createMemo(() => { const v = o[0](); E.onCleanup(() => setX(v + 1)); return v; }, "a");
  const b = E.createMemo(() => x() * 2, "b");
  E.createRenderEffect(() => [a(), x(), b()], v => log.push(v));
  E.flush();
  const t = E.action();
  t.run(() => E.setOptimistic(o[0], 1));
  await settle(E);
  t.end();
  await settle(E);
  eq("no torn screen", JSON.stringify(log.filter(v => v[2] !== v[1] * 2)), "[]");
  eq("x matches b", JSON.stringify(last(log).slice(1)), JSON.stringify([x(), x() * 2]));
});

const only = process.argv[2];
for (const [name, f] of Object.entries(T)) {
  if (only && !name.includes(only)) continue;
  console.log(name);
  const E = await fresh(process.env.ENGINE || "./engine.js");
  try { await f(E); } catch (e) { eq("threw", String(e.stack || e).split("\n").slice(0, 2).join(" / "), null); }
}
summary();
