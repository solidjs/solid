// Discarded executions, Ryan 12-19 20:24Z: the 71e5184e reproduction, and how
// a discarded execution stops contributing to demand, queued callbacks, lane
// scheduling and entanglement; what dropping a record cannot undo.
import { E, test, step, note, mount, mountMany, comp, held, events, reply, summary } from "./h.mjs";
const { signal, optimistic, memo, flush, begin } = E;

// 71e5184e: #4491 memo form, duringWrite, the reader creating a child render
// effect after it reads m1. Validation v3: a child built by a voided
// validation was born held, committed at the landing and ran with r:5 (an
// answer the parent never published), then was cleaned up. Main: only the
// landing's child runs.
test("71e5184e: a discarded parent's child never commits", () => {
  const log = [];
  const execs = [];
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
        const x = E.currentExec();
        const info = { id, exec: x, world: E.worldName(x.world), read: undefined };
        execs.push(info);
        const v = m1(); // throws while m1 is out: the execution waits
        info.read = v;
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
  step("log", () => log.join(" , "), "s:1 , r:off , s:2 , --reask , --mounted , --plain write , r:6 , child 4 run (r:6) , s:3");
  for (const i of execs)
    note(`r execution ${i.id}: world ${i.world}, read m1 ${i.read === undefined ? "(waited)" : i.read}, ${i.exec.disposed ? "discarded" : i.exec.world === E.SCREEN ? "promoted to the screen" : "live record"}${i.read !== undefined ? `, built child ${i.id}` : ""}`);
  const bad = execs.filter(i => i.exec.disposed && log.some(l => l === `child ${i.id} run (r:${i.read})`));
  if (bad.length) step("child of a discarded execution ran", () => bad.map(b => b.id).join(","), "none");
});

// demand: a waiting record is the hold's demand; dropping it releases the hold
test("demand: a discarded waiting record stops holding its hold", () => {
  const [x, setX] = signal(0, "x");
  const [y, setY] = signal(0, "y");
  const s = mountMany({ p: () => (x() ? comp("A") : "idle"), q: () => y() });
  const T = begin("T");
  T.run(() => { setX(1); setY(1); });
  T.end();
  step("T waits on A's record (x=1, y=1 held)", s, "p idle | q 0", { asks: "A" });
  setX(0); // joins T (same key), nets x: the record that waited is discarded
  flush();
  step("x nets: nothing waits, T lands y", s, "p idle | q 1", { asks: "", events: "cleanup A" });
});

const H = v => (v && v.comp ? v.comp : String(v));
// queued callbacks: callbacks run only when an execution is promoted; a record
// queued for re-run or for P1 and then discarded runs nothing
test("queued work of a discarded record runs nothing", () => {
  const [x, setX] = signal(0, "x");
  const [y, setY] = signal(0, "y");
  const cbs = [];
  let e;
  E.render(() => {
    e = E.effect(() => (x() ? comp("A") : y() ? comp("B") : "idle"), v => void cbs.push(H(v)), "p");
  });
  held(() => setX(1), "T1");
  held(() => setY(1), "T2"); // T2's record (B) queued for P1 when T1 lands
  E.answer("A");
  step("T1 lands; T2's record withdrawn by P1", () => cbs.join(","), "idle,A", { asks: "", events: "create A,create B,cleanup B" });
  note(`B's record never ran its callback; T2 landed with no record: ${E.liveWorlds().join(",") || "no live worlds"}`);
});

// lane scheduling: a superseded lane record does not hold the lane's reveal
test("lane: a superseded record in a guess lane does not hold the reveal", () => {
  const [view, setView] = optimistic(1, "view");
  const s = mount(() => (view() > 1 ? comp("V" + view()) : "v1"));
  const A = begin("A");
  A.run(() => setView(5));
  step("guess 5: the lane waits on V5", s, "v1", { asks: "V5", events: "create V5" });
  A.run(() => setView(7));
  step("guess 7 supersedes: V5's record dropped", s, "v1", { asks: "V7", events: "create V7,cleanup V5" });
  E.answer("V7");
  step("V7 answers: the lane reveals", s, "V7", { asks: "" });
  A.end();
  step("A ends: the guess reverts", s, "v1", { events: "cleanup V7" });
});

// entanglement: an effect's records never merge holds
test("entanglement: records of two holds stay independent", () => {
  const [x, setX] = signal(0, "x");
  const [y, setY] = signal(0, "y");
  const s = mount(() => [x() ? comp("A") : "a", y() ? comp("B") : "b"]);
  const T1 = held(() => setX(1), "T1");
  const T2 = held(() => setY(1), "T2");
  step("two records, two holds", s, "a|b", { asks: "A,B" });
  note(`T1 and T2 merged: ${E.find(T1.world) === E.find(T2.world)}`);
  if (E.find(T1.world) === E.find(T2.world)) step("records merged holds", () => "merged", "separate");
  E.answer("B");
  step("B answers: T2 lands alone; T1's record rebased", s, "a|B", { asks: "A,B" });
});

// what dropping a record cannot undo: a memo created by the record joins a hold
// (D-10), and the merge outlives the record
test("not undone: a record's child memo joins another hold, and the merge stays", () => {
  const [x, setX] = signal(0, "x");
  const [y, setY] = signal(0, "y");
  const [z, setZ] = signal("z0", "z");
  const d = memo(() => (x() ? E.ask("d" + x()) : "d0"), "d");
  const s = mountMany({
    d: () => d(),
    z: () => z(),
    p: () => (y() ? (() => { const c = memo(() => `c:${x()}`, "c"); return c(); })() : "idle")
  });
  const T1 = held(() => setX(1), "T1"); // x held on d1
  const T2 = held(() => { setY(1); setZ("z1"); }, "T2"); // the record creates c, which reads x held by T1
  note(`after T2: T1 and T2 merged: ${E.find(T1.world) === E.find(T2.world)} (c's first pass, born in T2, read x plainly: D-1/D-10)`);
  setY(0); // nets y: T2's record is discarded with c
  flush();
  note(`after y nets: merged still: ${E.find(T1.world) === E.find(T2.world)}`);
  step("y nets; z (T2's other write) stays held with T1", s, "d d0 | z z0 | p idle", { asks: "d1" });
  E.answer("d1");
  step("d1: z lands only with T1", s, "d d1 | z z1 | p idle", { asks: "" });
});
// reviewer 20:26Z: two open actions writing one key merge; the merged hold
// stays open until both bodies end
for (const order of ["A ends first", "B ends first"])
  test(`overlapping open actions, ${order}`, () => {
    const [x, setX] = signal(0, "x");
    const s = mount(() => x());
    const A = begin("A");
    const B = begin("B");
    A.run(() => setX(1));
    B.run(() => setX(2));
    const [first, second] = order === "A ends first" ? [A, B] : [B, A];
    first.end();
    step("one body ended, the other open", s, "0");
    second.end();
    step("both ended", s, "2");
  });

// reviewer 20:26Z: an owning branch grouped with a display read
for (const form of ["grouped", "split"])
  test(`owning branch beside continuous display writes, ${form}`, () => {
    const [x, setX] = signal(0, "x");
    const [label, setLabel] = signal("L0", "label");
    const s = form === "grouped" ? mount(() => [x() ? comp("A") : "none", label()]) : mountMany({ a: () => (x() ? comp("A") : "none"), l: () => label() });
    held(() => setX(1), "T");
    // each request answers 5 writes after it was asked (latency longer than the write interval)
    const born = new Map();
    for (let i = 1; i <= 300; i++) {
      setLabel("L" + i);
      flush();
      for (const f of E.openAsks) if (!born.has(f)) born.set(f, i);
      for (const f of [...E.openAsks]) if (i - born.get(f) >= 5 && E.openAsks.includes(f)) E.answer(f.key);
    }
    step("300 writes, each answer 5 writes late", s, form === "grouped" ? "none|L300" : "a A | l L300");
    note(`asks ${E.stats.asks}, rebases (supersede) ${E.stats.supersede}, live worlds ${E.liveWorlds().join(",")}`);
  });
summary();
