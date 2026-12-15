// Reviewer's base reproductions (12-15 10:59Z): S-12 / D-10 entanglement and zombie deferral.
import { fresh, tick, server, eq, summary } from "./harness.js";
const T = {};
const test = (n, f) => (T[n] = f);

test("S-12 committed frame keeps its inputs (D-10)", async E => {
  const q = server("slow");
  const [fixed, setFixed] = E.createSignal(false, "fixed");
  const [count, setCount] = E.createSignal(0, "count");
  const slow = E.createMemo(() => q(String(fixed())), "slow");
  const selected = E.createMemo(() => (fixed() ? 2 : count()), "selected");
  await q.answer("false", 0);
  const log = [];
  E.createRenderEffect(() => `${fixed()} | ${count()} | ${selected()} | ${slow()}`, v => log.push(v), "p");
  E.flush();
  eq("primed", log, ["false | 0 | 0 | 0"]);
  setFixed(true);
  E.flush();
  eq("1: held on slow(true)", log, ["false | 0 | 0 | 0"]);
  setCount(1);
  E.flush();
  eq("2: count joins the hold", log, ["false | 0 | 0 | 0"]);
  await q.answer("true", 1);
  E.flush();
  eq("3: lands together", log, ["false | 0 | 0 | 0", "true | 1 | 2 | 1"]);
});

test("S-12 render-effect arm", async E => {
  const q = server("slow");
  const [show, setShow] = E.createSignal(true, "show");
  const [count, setCount] = E.createSignal(1, "count");
  const slow = E.createMemo(() => q(String(show())), "slow");
  await q.answer("true", "s");
  const log = [];
  E.createRenderEffect(() => (show() ? `Panel ${count()}` : "hidden") + ` ${slow()}`, v => log.push(v), "panel");
  E.flush();
  setShow(false);
  E.flush();
  eq("held: nothing new", log, ["Panel 1 s"]);
  await q.answer("false", "t");
  E.flush();
  eq("commit", log, ["Panel 1 s", "hidden t"]);
});

test("plain committed input written during a hold joins it", async E => {
  const q = server("r");
  const [s, setS] = E.createSignal(false, "s");
  const [a, setA] = E.createSignal("a0", "a");
  const [c] = E.createSignal("c0", "c");
  const result = E.createMemo(() => q(s() ? c() : a()), "result");
  await q.answer("a0");
  q.take();
  const log = [];
  E.createRenderEffect(() => `${a()} ${result()}`, v => log.push(v), "e");
  E.flush();
  const t = E.action();
  t.run(() => setS(true));
  E.flush();
  setA("a1");
  E.flush();
  eq("a1 never beside r(a0)", log, ["a0 r(a0)"]);
  eq("asks", q.take(), ["c0"]);
  t.end();
  await q.answer("c0");
  E.flush();
  eq("lands together", log, ["a0 r(a0)", "a1 r(c0)"]);
});

for (const order of ["fixed first", "count first"])
  test(`S-12 both writes in one flush, ${order}`, async E => {
    const q = server("slow");
    const [fixed, setFixed] = E.createSignal(false, "fixed");
    const [count, setCount] = E.createSignal(0, "count");
    const slow = E.createMemo(() => q(String(fixed())), "slow");
    const selected = E.createMemo(() => (fixed() ? 2 : count()), "selected");
    await q.answer("false", 0);
    const log = [];
    E.createRenderEffect(() => `${fixed()} | ${count()} | ${selected()}`, v => log.push(v), "p");
    E.flush();
    const t = E.action();
    if (order === "fixed first") t.run(() => setFixed(true)), setCount(1);
    else setCount(1), t.run(() => setFixed(true));
    E.flush();
    eq("no tear", log, ["false | 0 | 0"]);
    t.end();
    await q.answer("true", 1);
    E.flush();
    eq("lands together", log, ["false | 0 | 0", "true | 1 | 2"]);
  });

for (const kind of ["memo", "effect"])
  test(`zombie: branch replaced and child ${kind} invalidated in one flush`, async E => {
    const [c, setC] = E.createSignal(true, "c");
    const [x, setX] = E.createSignal(0, "x");
    const log = [];
    const child = tag =>
      kind === "memo"
        ? E.createRenderEffect(E.createMemo(() => (log.push(`${tag}${x()}`), x()), "m" + tag), () => {}, "e" + tag)
        : E.createRenderEffect(() => `${tag}${x()}`, v => log.push(v), "e" + tag);
    E.createRenderEffect(() => (c() ? child("A") : child("B")), () => {}, "branch");
    E.flush();
    setC(false);
    setX(1);
    E.flush();
    eq("outgoing child does not run", log, ["A0", "B1"]);
  });

test("zombie: outgoing async child does not block its own removal (D-9)", async E => {
  const [c, setC] = E.createSignal(true, "c");
  const [x, setX] = E.createSignal(0, "x");
  const log = [];
  E.createRenderEffect(
    () => {
      if (c()) {
        const m = E.createMemo(() => (x() === 0 ? "A0" : new Promise(() => {})), "mA");
        E.createRenderEffect(m, v => log.push(v), "eA");
      } else E.createRenderEffect(() => `B${x()}`, v => log.push(v), "eB");
    },
    () => {},
    "branch"
  );
  E.flush();
  setC(false);
  setX(1);
  E.flush();
  await tick();
  E.flush();
  eq("replacement commits", log, ["A0", "B1"]);
});

test("zombie: held branch keeps its child memo live, drops it at the commit", async E => {
  const q = server("g");
  const [c, setC] = E.createSignal(true, "c");
  const [x, setX] = E.createSignal(0, "x");
  const gate = E.createMemo(() => q(String(c())), "gate");
  await q.answer("true", true);
  const log = [];
  E.createRenderEffect(
    () => {
      if (gate()) E.createRenderEffect(E.createMemo(() => `A${x()}`, "mA"), v => log.push(v), "eA");
      else E.createRenderEffect(() => `B${x()}`, v => log.push(v), "eB");
    },
    () => {},
    "branch"
  );
  E.flush();
  setC(false);
  E.flush();
  setX(1);
  E.flush();
  eq("zombie updates during the hold", log, ["A0", "A1"]);
  await q.answer("false", false);
  E.flush();
  setX(2);
  E.flush();
  eq("replaced at the commit", log, ["A0", "A1", "B1", "B2"]);
});

const only = process.argv[2];
for (const [name, fn] of Object.entries(T)) {
  if (only && !name.includes(only)) continue;
  console.log(name);
  const E = await fresh(process.env.ENGINE || "./engine.js");
  try { await fn(E); } catch (e) { eq("threw", String(e.stack).split("\n").slice(0, 3).join(" / "), null); }
}
summary();
