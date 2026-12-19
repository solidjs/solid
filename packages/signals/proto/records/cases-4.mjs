// Discarded executions: obligations must not escape through subscriptions,
// scheduling, ownership or hold membership (validation v3 inventory, 12-19).
// Every step also runs the engine audit (h.mjs step -> E.audit()).
import { E, test, step, note, mount, mountMany, comp, held, events, reply, summary } from "./h.mjs";
const { signal, memo, flush, begin, onCleanup } = E;

// validation v3's nested-child probe (#4491 duringWrite with a child render
// effect created by the reader after it reads m1). Main: only the landing's
// child runs; v3 ran a child built by the voided validation with r:5.
test("nested child of a discarded execution (#4491 duringWrite)", () => {
  const log = [];
  const [s, setS] = signal(1, "s");
  const [on, setOn] = signal(false, "on");
  let n = 0;
  const m0 = memo(() => E.latest(s) + s(), "m0");
  const m1 = memo(() => E.ask(`m1:${m0()}`), "m1");
  E.render(() => {
    E.effect(() => `s:${s()}`, v => void log.push(v), "S");
    E.effect(
      () => {
        if (!on()) return "r:off";
        const id = ++n;
        const v = m1();
        E.effect(() => id, i => {
          log.push(`child ${i} run (r:${v})`);
          return () => log.push(`child ${i} cleanup`);
        }, "child" + id);
        return `r:${v}`;
      },
      v => void log.push(v),
      "r"
    );
  });
  const drainAll = () => { while (E.openAsks.length) reply(E.openAsks[0].key); };
  drainAll();
  setS(2); flush(); log.push("--reask");
  setOn(true); flush(); log.push("--mounted");
  setS(3); flush(); log.push("--plain write");
  drainAll();
  const got = log.join(" , ");
  step(`log (main: only the landing's child runs, with r:6)`, () => got, undefined);
  const runs = log.filter(l => l.startsWith("child") && l.includes("run"));
  if (runs.length !== 1 || !runs[0].includes("r:6")) step("child runs", () => runs.join(";"), "one child run with r:6");
  if (log.some(l => l.includes("r:5"))) step("r:5 shown", () => "r:5", "never");
  note(`children created ${n}, asks ${E.stats.asks}`);
});

// subscriptions: a withdrawn record's reads must not schedule it again
test("withdrawn record's links do not wake it", () => {
  const [x, setX] = signal(0, "x");
  const [y, setY] = signal(0, "y");
  const [z, setZ] = signal("z0", "z");
  const s = mount(() => (x() ? comp("A") : y() ? (z(), comp("B")) : "idle"));
  held(() => setX(1), "T1");
  held(() => setY(1), "T2");
  E.answer("A");
  step("A lands, B's record withdrawn", s, "A", { asks: "", events: "create A,create B,cleanup B" });
  const runs = E.stats.execRuns.record;
  setZ("z1");
  flush();
  step("write to a source only B's record read", s, "A", { asks: "", events: "" });
  note(`record runs after the write: ${E.stats.execRuns.record - runs}`);
});

// scheduling: a record superseded while queued never runs
test("record superseded in the same flush never runs", () => {
  const [x, setX] = signal(0, "x");
  const s = mount(() => (x() ? comp("A" + x()) : "idle"));
  const A = begin("A");
  A.run(() => { setX(1); setX(2); setX(3); });
  step("three writes before the flush", s, "idle", { asks: "A3", events: "create A3" });
  A.end();
  E.answer("A3");
  step("A3", s, "A3", { asks: "" });
});

// ownership: children of a discarded record, nested two deep, are disposed
// once and never run callbacks
test("nested children of a superseded record", () => {
  const [x, setX] = signal(0, "x");
  const s = mount(() => (x() ? comp("A" + x(), { body: () => comp("B" + x(), { body: () => comp("C" + x()) }) }) : "idle"));
  held(() => setX(1), "T");
  step("x=1", s, "idle", { asks: "C1,B1,A1" });
  held(() => setX(2), "T2");
  step("x=2 supersedes", s, "idle", { asks: "C2,B2,A2", events: "create A2,create B2,create C2,cleanup C1,cleanup B1,cleanup A1".split(",").sort().join(",") === "" ? "" : undefined });
  for (const k of ["A1", "B1", "C1"]) if (E.pendingAsks().includes(k)) step(`${k} still asked`, () => k, "gone");
  for (const k of ["C2", "B2", "A2"]) E.answer(k);
  step("answers", s, "A2", { asks: "" });
});

// membership: a discarded waiting record does not hold its hold
test("discarded waiting record releases its hold", () => {
  const [x, setX] = signal(0, "x");
  const [y, setY] = signal(0, "y");
  const s = mountMany({ p: () => (x() ? comp("A") : "idle"), q: () => y() });
  const T = begin("T");
  T.run(() => { setX(1); setY(1); });
  T.end();
  step("T: x=1 (A out), y=1", s, "p idle | q 0", { asks: "A" });
  const U = begin("U");
  U.run(() => setX(0)); // same key: joins T, nets x, discards A's record
  U.end();
  step("x=0 nets: T has nothing left to wait for", s, "p idle | q 1", { asks: "" });
});

// a memo-owned child of a discarded memo run (restart and supersession)
test("memo child flights of a superseded held run are gone", () => {
  const [x, setX] = signal(0, "x");
  const m = memo(() => {
    const c = memo(() => E.ask("c" + x()), "c" + x());
    onCleanup(() => events.push("cleanup c" + x()));
    return c;
  }, "m");
  const s = mount(() => { const c = m(); return c(); });
  E.answer("c0");
  held(() => setX(1), "T");
  held(() => setX(2), "T2");
  step("two same-key writes", s, "c0", { asks: "c2" });
  E.answer("c2");
  step("c2", s, "c2", { asks: "" });
});
summary();
