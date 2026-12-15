// Base semantics (no optimism): run against both builds; results must match.
import { fresh, tick, server, eq, summary } from "./harness.js";
const T = {};
const test = (n, f) => (T[n] = f);
test("sync diamond computes once per write", async E => {
  const [s, set] = E.createSignal(1, "s");
  const a = E.createMemo(() => s() * 2, "a"), b = E.createMemo(() => s() + 1, "b");
  const c = E.createMemo(() => a() + b(), "c");
  const log = [];
  E.createRenderEffect(c, v => log.push(v));
  E.resetStats();
  set(2); E.flush(); set(3); E.flush();
  eq("values", log, [4, 7, 10]);
  eq("c computes", E.stats.byName.c, { p: 2, d: 0, e: 0 });
});
test("unheld write with async downstream holds the whole change (F-2)", async E => {
  const q = server();
  const [s, set] = E.createSignal(0, "s");
  const m = E.createMemo(() => q(s()), "m");
  await q.answer(0); q.take();
  const log = [];
  E.createRenderEffect(() => `${s()} ${m()}`, v => log.push(v));
  set(1); E.flush();
  eq("held", log, ["0 q(0)"]);
  await q.answer(1);
  eq("lands whole", log, ["0 q(0)", "1 q(1)"]);
});
test("D-10: plain write to an input the held pass stopped reading", async E => {
  const q = server();
  const [c, setC] = E.createSignal(false, "c");
  const [a] = E.createSignal("a", "a");
  const [b, setB] = E.createSignal("b0", "b");
  const sel = E.createMemo(() => (c() ? a() : b()), "sel");
  const m = E.createMemo(() => q(sel()), "m");
  await q.answer("b0"); q.take();
  const log = [];
  E.createRenderEffect(() => `${b()} ${sel()}`, v => log.push(v));
  const t = E.action();
  t.run(() => setC(true)); E.flush();
  E.resetStats();
  setB("b1"); E.flush();
  // S-12: the write entangles through the kept input before it commits; the
  // held proposal did not read b, so it stays right without a pass.
  eq("sel joins the hold without a pass", E.stats.byName.sel, undefined);
  eq("screen: b1 never beside the old sel", log, ["b0 b0"]);
  t.end(); await tick(); await q.answer("a");
  eq("lands", log.at(-1), "b1 a");
});
test("netting write proposes nothing (D-8)", async E => {
  const q = server();
  const [s, set] = E.createSignal(0, "s");
  const m = E.createMemo(() => q(s()), "m");
  await q.answer(0); q.take();
  const t = E.action();
  t.run(() => set(1)); E.flush();
  t.run(() => set(0)); E.flush();
  eq("asks", q.take(), ["1"]);
  t.end(); await tick();
  const log = []; E.createRenderEffect(m, v => log.push(v));
  eq("committed", log, ["q(0)"]);
});
const only = process.argv[2];
for (const [name, fn] of Object.entries(T)) {
  if (only && !name.includes(only)) continue;
  console.log(name);
  const E = await fresh(process.env.ENGINE || "./engine.js");
  try { await fn(E); } catch (e) { eq("threw", String(e.stack).split("\n").slice(0, 3).join(" / "), null); }
}
summary();
