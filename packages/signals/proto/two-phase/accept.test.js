// Acceptance cases for the two-phase prototype.
import { fresh, tick, server, eq, summary } from "./harness.js";

const T = {};
const test = (name, fn) => (T[name] = fn);

// ---- parity regression (Ryan 12-15 09:41Z) -------------------------------------
for (const form of ["direct", "memo", "async memo"])
  test(`parity: ${form} isPending(s) across 3 consecutive actions`, async E => {
    const [s, setS] = E.createSignal(0, "s");
    const src =
      form === "direct"
        ? () => E.isPending(s)
        : form === "memo"
          ? E.createMemo(() => E.isPending(s), "pending")
          : E.createMemo(() => Promise.resolve(E.isPending(s)), "pending");
    await tick();
    const log = [];
    E.createRenderEffect(() => (form === "direct" ? src() : src()), v => log.push(v));
    await tick();
    for (let i = 1; i <= 3; i++) {
      const a = E.action();
      a.run(() => setS(i));
      E.flush();
      await tick();
      a.end();
      await tick();
      E.flush();
      await tick();
    }
    eq("shows", log, [false, true, false, true, false, true, false]);
  });

// ---- case 1 + case 5: mixed latest(s) + s() async reader -----------------------------
for (const order of ["screen first", "frame first"])
  test(`case 1: mixed reader, ${order}`, async E => {
    const q = server();
    const [s, setS] = E.createSignal(0, "s");
    const m = E.createMemo(() => q([E.latest(s), s()]), "m");
    await q.answer([0, 0]);
    q.take();
    const log = [];
    E.createRenderEffect(m, v => log.push(v));
    const a = E.action();
    a.run(() => setS(1));
    E.flush();
    eq("asks on held write", q.take().sort(), ["[1,0]", "[1,1]"]);
    if (order === "screen first") {
      await q.answer([1, 0]);
      eq("screen answer shows ahead", log, ["q([0,0])", "q([1,0])"]);
      a.end();
      await tick();
      await q.answer([1, 1]);
    } else {
      a.end();
      await tick();
      await q.answer([1, 1]);
      eq("frame answer lands", log, ["q([0,0])", "q([1,1])"]);
      await q.answer([1, 0]).catch(() => {});
    }
    eq("asks after", q.take(), []);
    eq("final", log.at(-1), "q([1,1])");
    eq("no stale screen answer after landing", log.filter(x => x === "q([1,0])").length <= 1, true);
  });

test("case 5: superseding write s -> 2", async E => {
  const q = server();
  const [s, setS] = E.createSignal(0, "s");
  const m = E.createMemo(() => q([E.latest(s), s()]), "m");
  await q.answer([0, 0]);
  q.take();
  const log = [];
  E.createRenderEffect(m, v => log.push(v));
  const pend = [];
  E.createRenderEffect(() => E.isPending(m), v => pend.push(v));
  const a = E.action();
  a.run(() => setS(1));
  E.flush();
  q.take();
  a.run(() => setS(2));
  E.flush();
  eq("asks on superseding write", q.take().sort(), ["[2,0]", "[2,2]"]);
  await q.answer([1, 0]);
  await q.answer([1, 1]);
  eq("superseded answers never show", log, ["q([0,0])"]);
  await q.answer([2, 0]);
  eq("screen answer shows", log, ["q([0,0])", "q([2,0])"]);
  a.end();
  await tick();
  await q.answer([2, 2]);
  eq("lands", log, ["q([0,0])", "q([2,0])", "q([2,2])"]);
  eq("pending", pend, [false, true, false]);
});

test("case 5: netting write s -> 0", async E => {
  const q = server();
  const [s, setS] = E.createSignal(0, "s");
  const m = E.createMemo(() => q([E.latest(s), s()]), "m");
  await q.answer([0, 0]);
  q.take();
  const log = [];
  E.createRenderEffect(m, v => log.push(v));
  const pend = [];
  E.createRenderEffect(() => E.isPending(m), v => pend.push(v));
  const a = E.action();
  a.run(() => setS(1));
  E.flush();
  q.take();
  a.run(() => setS(0));
  E.flush();
  eq("asks on netting write", q.take(), []);
  eq("pending after netting", pend, [false, true, false]);
  await q.answer([1, 0]);
  await q.answer([1, 1]);
  a.end();
  await tick();
  eq("void answers never show", log, ["q([0,0])"]);
});

// ---- case 2: discriminator ask(latest(s() ? a : b)) ------------------------------
test("case 2: discriminator", async E => {
  const q = server();
  const [s, setS] = E.createSignal(false, "s");
  const [a, setA] = E.createSignal("a0", "a");
  const [b, setB] = E.createSignal("b0", "b");
  const m = E.createMemo(() => q(E.latest(s() ? a : b)), "m");
  await q.answer("b0");
  q.take();
  const log = [];
  E.createRenderEffect(m, v => log.push(v));
  const act = E.action();
  act.run(() => setS(true));
  E.flush();
  eq("held write to s", q.take(), ["a0"]);
  setB("b1");
  E.flush();
  eq("write to b mid-hold", q.take(), ["b1"]);
  setA("a1");
  E.flush();
  eq("write to a mid-hold", q.take(), ["a1"]);
  await q.answer("b1");
  eq("screen shows b1 ahead", log, ["q(b0)", "q(b1)"]);
  act.end();
  await tick();
  await q.answer("a1");
  eq("landing", q.take(), []);
  eq("landed", log.at(-1), "q(a1)");
  setB("b2");
  E.flush();
  eq("write to b after landing", q.take(), []);
});

// ---- case 4: two independent actions sharing a reader ------------------------------------
test("case 4: render effect x() + y()", async E => {
  const [x, setX] = E.createSignal(0, "x");
  const [y, setY] = E.createSignal(0, "y");
  const log = [];
  E.createRenderEffect(() => `${x()},${y()}`, v => log.push(v));
  const A = E.action(),
    B = E.action();
  A.run(() => setX(1));
  B.run(() => setY(1));
  E.flush();
  eq("during holds", log, ["0,0"]);
  A.end();
  await tick();
  eq("A lands", log, ["0,0", "1,0"]);
  B.end();
  await tick();
  eq("B lands", log, ["0,0", "1,0", "1,1"]);
});
test("case 4: memo x() + y() merges holds", async E => {
  const [x, setX] = E.createSignal(0, "x");
  const [y, setY] = E.createSignal(0, "y");
  const M = E.createMemo(() => x() + y(), "M");
  const log = [];
  E.createRenderEffect(M, v => log.push(v));
  const A = E.action(),
    B = E.action();
  A.run(() => setX(1));
  B.run(() => setY(10));
  E.flush();
  A.end();
  await tick();
  eq("A alone does not land M", log, [0]);
  B.end();
  await tick();
  eq("lands merged", log, [0, 11]);
  eq("M computes (one flush carried both writes)", E.stats.byName.M, { p: 2, d: 0, e: 0 });
});
test("case 4: render effect latest(x) + y()", async E => {
  const [x, setX] = E.createSignal(0, "x");
  const [y, setY] = E.createSignal(0, "y");
  const log = [];
  E.createRenderEffect(() => `${E.latest(x)},${y()}`, v => log.push(v));
  const A = E.action(),
    B = E.action();
  A.run(() => setX(1));
  E.flush();
  B.run(() => setY(1));
  E.flush();
  eq("shows x ahead only", log, ["0,0", "1,0"]);
  A.end();
  await tick();
  B.end();
  await tick();
  eq("landings", log, ["0,0", "1,0", "1,1"]);
});

// ---- case 3: optimistic checkout ----------------------------------------------------
test("case 3: checkout", async E => {
  const api = server("api");
  const [rev, setRev] = E.createSignal(0, "rev");
  const serverQty = E.createMemo(() => (rev(), api("qty")), "serverQty");
  await api.answer("qty", 1);
  const total = E.createMemo(() => api(`total:${serverQty()}`), "total");
  await api.answer("total:1", 10);
  const log = [];
  E.createRenderEffect(() => `qty ${E.latest(serverQty)}${E.isPending(serverQty) ? " (dim)" : ""}`, v => log.push(v));
  E.createRenderEffect(() => `total ${E.latest(total)}${E.isPending(total) ? " (dim)" : ""}`, v => log.push(v));
  api.take();
  const a = E.action();
  a.run(() => E.setOptimistic(serverQty, 2));
  E.flush();
  await tick();
  eq("guess shows, total asks once", api.take(), ["total:2"]);
  eq("screen", log, ["qty 1", "total 10", "qty 2", "total 10 (dim)"]);
  a.run(() => E.refresh(serverQty));
  E.flush();
  eq("refresh re-asks", api.take(), ["qty"]);
  await api.answer("total:2", 20);
  eq("total answer shows ahead", log.at(-1), "total 20");
  await api.answer("qty", 2);
  a.end();
  await tick();
  E.flush();
  await tick();
  eq("asks at landing", api.take(), []);
  eq("final", [log.findLast(x => x.startsWith("qty")), log.findLast(x => x.startsWith("total"))], ["qty 2", "total 20"]);
  console.log("       screen:", log.join(" | "));
});

// ---- worked example: selected / result ------------------------------------------------
function setupWorked(E, { enabledStart = false, latestB = false } = {}) {
  const q = server("r");
  const [enabled, setEnabled] = E.createSignal(enabledStart, "enabled");
  const [a, setA] = E.createSignal("a0", "a");
  const [b, setB] = E.createSignal("b0", "b");
  const selected = E.createMemo(() => (enabled() ? E.latest(a) : latestB ? E.latest(b) : b()), "selected");
  const result = E.createMemo(() => q(selected()), "result");
  return { q, enabled, setEnabled, a, setA, b, setB, selected, result };
}
test("worked example: selected / result", async E => {
  const w = setupWorked(E);
  await w.q.answer("b0");
  w.q.take();
  const log = [];
  E.createRenderEffect(w.result, v => log.push(v));
  const t = E.action();
  t.run(() => w.setEnabled(true));
  E.flush();
  eq("1. held enabled", w.q.take(), ["a0"]);
  w.setA("a1");
  E.flush();
  eq("2. plain write a", w.q.take(), ["a1"]);
  w.setB("b1");
  E.flush();
  eq("3. plain write b", w.q.take(), []);
  eq("3. screen keeps r(b0)", log, ["r(b0)"]);
  t.run(() => w.setEnabled(false));
  E.flush();
  eq("4. netting enabled", w.q.take(), ["b1"]);
  t.end();
  await tick();
  await w.q.answer("a0").catch(() => {});
  await w.q.answer("a1").catch(() => {});
  eq("stale answers do not show", log, ["r(b0)"]);
  await w.q.answer("b1");
  eq("landing", log, ["r(b0)", "r(b1)"]);
  eq("selected computes (step 3 joins through the kept input without a pass)", E.stats.byName.selected, { p: 4, d: 0, e: 0 });
});
test("variant 1: b() replaced by latest(b) (hole 1)", async E => {
  const w = setupWorked(E, { latestB: true });
  await w.q.answer("b0");
  w.q.take();
  const log = [];
  E.createRenderEffect(w.selected, v => log.push(v));
  // result is shown too: an async reader nothing shows holds nothing (F-3,
  // transitive demand), so the lane would have no question to wait on
  E.createRenderEffect(w.result, () => {});
  const t = E.action();
  t.run(() => w.setEnabled(true));
  E.flush();
  eq("1. held enabled", w.q.take(), ["a0"]);
  const u = E.action();
  u.run(() => w.setB("b1"));
  E.flush();
  eq("its lane asks b1", w.q.take(), ["b1"]);
  eq("selected waits with its lane (F-1 in the lane)", log, ["b0"]);
  await w.q.answer("b1");
  eq("b held elsewhere: screen shows latest(b) ahead", log, ["b0", "b1"]);
});
test("variant 2: enabled committed true, action B holds a (adoption)", async E => {
  const w = setupWorked(E, { enabledStart: true });
  await w.q.answer("a0");
  w.q.take();
  const log = [];
  E.createRenderEffect(() => `${w.selected()} ${w.result()}`, v => log.push(v));
  const B = E.action();
  B.run(() => w.setA("a1"));
  E.flush();
  eq("lane asks a1", w.q.take(), ["a1"]);
  eq("lane waits for its answer (F-1 in the lane)", log, ["a0 r(a0)"]);
  await w.q.answer("a1");
  eq("lane shows ahead of B", log, ["a0 r(a0)", "a1 r(a1)"]);
  B.end();
  await tick();
  E.flush();
  eq("B lands: no second request", w.q.take(), []);
  eq("B lands: nothing re-runs", log, ["a0 r(a0)", "a1 r(a1)"]);
  eq("selected computes", E.stats.byName.selected, { p: 2, d: 0, e: 0 });
});

// ---- hole 3: simultaneous writes, both orders --------------------------------------
for (const order of ["a then enabled", "enabled then a"])
  test(`hole 3: same flush, ${order}`, async E => {
    const w = setupWorked(E, { enabledStart: true });
    await w.q.answer("a0");
    w.q.take();
    const log = [];
    E.createRenderEffect(() => `${w.selected()} ${w.result()}`, v => log.push(v));
    E.resetStats();
    if (order === "a then enabled") w.setA("a1"), w.setEnabled(false);
    else w.setEnabled(false), w.setA("a1");
    E.flush();
    // the flush holds on r(b0); latest(a) shows a1 ahead of that hold (F-6, D-22)
    eq("asks", w.q.take().sort(), ["a1", "b0"]);
    eq("held screen", log, ["a0 r(a0)"]);
    await w.q.answer("a1");
    eq("lane shows a1 ahead", log, ["a0 r(a0)", "a1 r(a1)"]);
    await w.q.answer("b0");
    eq("lands", log, ["a0 r(a0)", "a1 r(a1)", "b0 r(b0)"]);
    eq("computes [frame, display]", [E.stats.p, E.stats.d], [2, 2]);
  });
for (const order of ["a then enabled", "enabled then a"])
  test(`hole 3: enabled held, a plain, ${order}`, async E => {
    const w = setupWorked(E, { enabledStart: true });
    await w.q.answer("a0");
    w.q.take();
    const log = [];
    E.createRenderEffect(() => `${w.selected()} ${w.result()}`, v => log.push(v));
    const t = E.action();
    if (order === "a then enabled") w.setA("a1"), t.run(() => w.setEnabled(false));
    else t.run(() => w.setEnabled(false)), w.setA("a1");
    E.flush();
    eq("asks", w.q.take().sort(), ["a1", "b0"]);
    await w.q.answer("a1");
    eq("screen follows a ahead of the held branch switch", log, ["a0 r(a0)", "a1 r(a1)"]);
    t.end();
    await tick();
    await w.q.answer("b0");
    eq("lands", log, ["a0 r(a0)", "a1 r(a1)", "b0 r(b0)"]);
  });

// ---- a landed pass that read ahead of a hold still out ------------------------------
test("landing re-check: [isPending(s2), u()] lands with t while t2 is out", async E => {
  const [s2, setS2] = E.createSignal(0, "s2");
  const [u, setU] = E.createSignal(0, "u");
  const r = E.createMemo(() => `${E.isPending(s2)} ${u()}`, "r");
  const log = [];
  E.createRenderEffect(r, v => log.push(v));
  const t = E.action(), t2 = E.action();
  t2.run(() => setS2(1));
  E.flush();
  t.run(() => setU(1));
  E.flush();
  t.end();
  await tick();
  E.flush();
  eq("pending stays on screen after t lands", log, ["false 0", "true 0", "true 1"]);
  t2.end();
  await tick();
  E.flush();
  eq("t2 lands", log.at(-1), "false 1");
  setU(2);
  E.flush();
  eq("plain write after both", log.at(-1), "false 2");
  eq("r computes after both landed", E.stats.byName.r.p + E.stats.byName.r.d <= 8, true);
});

// ---- zombies: a held branch switch keeps the displayed children live ------------------
test("zombies: held owner re-run keeps displayed child updating", async E => {
  const [c, setC] = E.createSignal(true, "c");
  const [x, setX] = E.createSignal(0, "x");
  const log = [];
  E.createMemo(() => {
    if (c()) E.createRenderEffect(() => `A ${x()}`, v => log.push(v), "effA");
    else E.createRenderEffect(() => `B ${x()}`, v => log.push(v), "effB");
  }, "branch");
  await tick();
  const t = E.action();
  t.run(() => setC(false));
  E.flush();
  eq("new branch waits", log, ["A 0"]);
  setX(1);
  E.flush();
  eq("zombie keeps updating", log, ["A 0", "A 1"]);
  t.end();
  await tick();
  E.flush();
  eq("commit swaps branches", log, ["A 0", "A 1", "B 1"]);
  setX(2);
  E.flush();
  eq("old branch disposed", log, ["A 0", "A 1", "B 1", "B 2"]);
});

const only = process.argv[2];
for (const [name, fn] of Object.entries(T)) {
  if (only && !name.includes(only)) continue;
  console.log(name);
  const E = await fresh(process.env.ENGINE || "./engine.js");
  try {
    await fn(E);
  } catch (e) {
    eq("threw", String(e.stack).split("\n").slice(0, 3).join(" / "), null);
  }
}
summary();
