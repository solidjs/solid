// Reviewer's four reproductions (12-15 10:45Z).
import { fresh, tick, server, eq, summary } from "./harness.js";
const T = {};
const test = (n, f) => (T[n] = f);

for (const form of ["inline", "extracted"])
  test(`R1 ${form} latest beside a result derived from it`, async E => {
    const q = server("r");
    const [s, setS] = E.createSignal(0, "s");
    const ls = form === "extracted" ? E.createMemo(() => E.latest(s), "ls") : null;
    const L = () => (ls ? ls() : E.latest(s));
    const result = E.createMemo(() => q(ls ? ls() : E.latest(s)), "result");
    await q.answer(0);
    q.take();
    const log = [];
    E.createRenderEffect(() => `${L()} ${result()}`, v => log.push(v));
    const t = E.action();
    t.run(() => setS(1));
    E.flush();
    eq("requests", q.take(), ["1"]);
    eq("screen before the answer", log, ["0 r(0)"]);
    await q.answer(1);
    eq("screen after", log, ["0 r(0)", "1 r(1)"]);
    t.end();
    await tick();
    E.flush();
    eq("landing changes nothing", log, ["0 r(0)", "1 r(1)"]);
    eq("no request at landing", q.take(), []);
  });

test("R2b original three relationships with a plain a()", async E => {
  const q = server("r");
  const [s, setS] = E.createSignal(false, "s");
  const [a, setA] = E.createSignal("a0", "a");
  const [b] = E.createSignal("b0", "b");
  const [c] = E.createSignal("c0", "c");
  const result = E.createMemo(() => {
    const next = E.latest(s);
    return q(s() ? E.latest(c) : next ? E.latest(b) : a());
  }, "result");
  await q.answer("a0");
  q.take();
  const log = [];
  E.createRenderEffect(() => `${a()} ${result()}`, v => log.push(v));
  const t = E.action();
  t.run(() => setS(true));
  E.flush();
  eq("asks", q.take().sort(), ["b0", "c0"]);
  setA("a1");
  E.flush();
  eq("a1 never beside r(a0)", log, ["a0 r(a0)"]);
  eq("no request for a", q.take(), []);
  await q.answer("b0");
  eq("lane shows with a still committed", log.at(-1), "a0 r(b0)");
  t.end();
  await q.answer("c0");
  E.flush();
  eq("lands together", log.at(-1), "a1 r(c0)");
});

test("R2c disposing the three-relationship reader releases its committed links (D-9)", async E => {
  const q = server("r");
  const [s, setS] = E.createSignal(false, "s");
  const [a, setA] = E.createSignal("a0", "a");
  const [b] = E.createSignal("b0", "b");
  const [c] = E.createSignal("c0", "c");
  let dispose;
  const log = [];
  E.createRoot(d => {
    dispose = d;
    const result = E.createMemo(() => {
      const next = E.latest(s);
      return q(s() ? E.latest(c) : next ? E.latest(b) : a());
    }, "result");
    E.createRenderEffect(() => `${a()} ${result()}`, v => log.push(v));
  });
  await q.answer("a0");
  q.take();
  const t = E.action();
  t.run(() => setS(true));
  E.flush();
  eq("asks", q.take().sort(), ["b0", "c0"]);
  dispose();
  eq("no committed link left on a", (a.node.csubs ? a.node.csubs.size : 0) + a.node.subs.size + a.node.psubs.size, 0);
  const aLog = [];
  E.createRenderEffect(a, v => aLog.push(v));
  E.flush();
  setA("a1");
  E.flush();
  eq("independent write commits at once", aLog, ["a0", "a1"]);
  await q.answer("b0").catch(() => {});
  await q.answer("c0").catch(() => {});
  t.end();
  await tick();
  E.flush();
  eq("still committed", aLog.at(-1), "a1");
});

test("R5 successive held writes 0 -> 1 -> 2: the face keeps no stored value", async E => {
  const q = server("r");
  const [s, setS] = E.createSignal(0, "s");
  const [u, setU] = E.createSignal(0, "u");
  const result = E.createMemo(() => q(E.latest(s)), "result");
  await q.answer(0);
  q.take();
  const log = [];
  E.createRenderEffect(() => `${E.latest(s)} ${result()} u${u()}`, v => log.push(v));
  const t = E.action();
  t.run(() => setS(1));
  E.flush();
  await q.answer(1);
  E.flush();
  eq("first lane revealed", log, ["0 r(0) u0", "1 r(1) u0"]);
  t.run(() => setS(2));
  E.flush();
  eq("second lane out: screen keeps 1", log.at(-1), "1 r(1) u0");
  eq("node holds no shown value", Object.keys(s.node).includes("shown") || (s.node.face && "shown" in s.node.face), false);
  setU(1);
  E.flush();
  eq("an unrelated wake of that effect waits with the lane", log.at(-1), "1 r(1) u0");
  const mount = [];
  E.createRenderEffect(() => `${E.latest(s)}`, v => mount.push(v));
  E.flush();
  eq("a new mount shows the newest at once", mount, ["2"]);
  await q.answer(2);
  E.flush();
  eq("lane lands", log.at(-1), "2 r(2) u1");
  t.end();
  await tick();
  E.flush();
  eq("commit changes nothing on screen", log.at(-1), "2 r(2) u1");
  eq("asks", q.take(), ["1", "2"]);
});

test("R2 committed-only source write (three relationships)", async E => {
  const q = server("r");
  const [s, setS] = E.createSignal(false, "s");
  const [a, setA] = E.createSignal("a0", "a");
  const [b] = E.createSignal("b0", "b");
  const [c] = E.createSignal("c0", "c");
  const result = E.createMemo(() => {
    const next = E.latest(s);
    return q(s() ? E.latest(c) : next ? E.latest(b) : E.latest(a));
  }, "result");
  await q.answer("a0");
  q.take();
  const log = [];
  E.createRenderEffect(result, v => log.push(v));
  const t = E.action();
  t.run(() => setS(true));
  E.flush();
  q.take();
  E.resetStats();
  setA("a1");
  E.flush();
  eq("write to a: no request (neither live pass reads a)", q.take(), []);
  eq("executions", E.stats.byName.result || { p: 0, d: 0, e: 0 }, { p: 0, d: 0, e: 0 });
  t.run(() => setS(false));
  E.flush();
  eq("netting: committed frame is stale, asks a1 once", q.take(), ["a1"]);
});

for (const form of ["direct", "memo"])
  test(`R3 ${form} isPending(s) after hold then netting`, async E => {
    const [s, setS] = E.createSignal(0, "s");
    const pm = E.createMemo(() => E.isPending(s), "pm");
    const log = [];
    E.createRenderEffect(() => (form === "memo" ? pm() : E.isPending(s)), v => log.push(v));
    const t = E.action();
    t.run(() => setS(1));
    E.flush();
    t.run(() => setS(0));
    E.flush();
    t.end();
    await tick();
    E.flush();
    eq("shows", log, [false, true, false]);
  });

test("R4a sync branch replacement and child invalidation in one flush", async E => {
  const [c, setC] = E.createSignal(true, "c");
  const [x, setX] = E.createSignal(0, "x");
  const log = [];
  E.createMemo(() => {
    if (c()) E.createRenderEffect(() => `A${x()}`, v => log.push(v), "effA");
    else E.createRenderEffect(() => `B${x()}`, v => log.push(v), "effB");
  }, "branch");
  await tick();
  setC(false);
  setX(1);
  E.flush();
  eq("outgoing child does not run", log, ["A0", "B1"]);
});
test("R4b branch replaced by nothing disposes its child", async E => {
  const [c, setC] = E.createSignal(true, "c");
  const [x, setX] = E.createSignal(0, "x");
  const log = [];
  E.createMemo(() => {
    if (c()) E.createRenderEffect(() => `A${x()}`, v => log.push(v), "effA");
  }, "branch");
  await tick();
  setC(false);
  E.flush();
  setX(1);
  E.flush();
  eq("old child gone", log, ["A0"]);
});
test("R4c held branch: zombie keeps updating, does not run after the commit", async E => {
  const [c, setC] = E.createSignal(true, "c");
  const [x, setX] = E.createSignal(0, "x");
  const log = [];
  E.createMemo(() => {
    if (c()) E.createRenderEffect(() => `A${x()}`, v => log.push(v), "effA");
  }, "branch");
  await tick();
  const t = E.action();
  t.run(() => setC(false));
  E.flush();
  setX(1);
  E.flush();
  t.end();
  await tick();
  E.flush();
  setX(2);
  E.flush();
  eq("zombie updates during the hold, then goes", log, ["A0", "A1"]);
});

const only = process.argv[2];
for (const [name, fn] of Object.entries(T)) {
  if (only && !name.includes(only)) continue;
  console.log(name);
  const E = await fresh(process.env.ENGINE || "./engine.js");
  try { await fn(E); } catch (e) { eq("threw", String(e.stack).split("\n").slice(0, 3).join(" / "), null); }
}
summary();
