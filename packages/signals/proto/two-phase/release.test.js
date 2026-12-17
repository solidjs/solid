// R1 (F-3): a memo nobody reads any more holds nothing. When its last reader
// goes away it is released: its proposal and flight drop, its links go, and it
// computes again only when something reads it. Cases built before the action
// and while its hold is up.
import { fresh, tick, server, eq, known, summary, view, runGrouped } from "./harness.js";

const T = {};
const test = (n, f) => (T[n] = f);
// Assertions follow an explicit flush directly where no further answer is needed:
// a wakeup the engine forgets is not covered by a later flush.

// Gating the only reader away from a flight that never answers lets the write land.
for (const when of ["before", "during"])
  test(`gate away from a never-answering memo, built ${when} the hold`, async E => {
    const q = server("q");
    const [s, setS] = E.createSignal(0, "s");
    const [show, setShow] = E.createSignal(true, "show");
    const frames = [];
    const build = () => {
      const m = E.createMemo(() => q(`m${s()}`), "m");
      view(E, [s, () => (show() ? m() : "hidden")], v => v.join("|"), f => frames.push(f));
    };
    if (when === "before") build(), E.flush(), await q.answer("m0", "a0"), E.flush();
    const t = E.action();
    t.run(() => setS(1));
    E.flush();
    if (when === "during") build(), E.flush();
    t.end();
    E.flush();
    // the data binding waits (a mount built during the hold shows nothing for it;
    // a separate binding of s alone shows the committed 0 at once, as on main)
    eq("the hold waits on the reader's question", (frames.at(-1) ?? "").split("|")[1] || null, when === "before" ? "a0" : null);
    setShow(false);
    E.flush();
    eq("released: the write lands without the answer", frames.at(-1), "1|hidden");
    eq("nothing more asked", q.take().filter(k => k !== "m0"), ["m1"]);
    // reading again wakes it with the current input
    setShow(true);
    E.flush();
    eq("read again: it asks with the current input", q.take(), ["m1"]);
    eq("never shows its old value beside the new input", frames.at(-1), "1|hidden");
    // the released flight may still answer (main leaves it outstanding too): it is not the reader's
    if (q.outstanding().length > 1) await q.answerOne("m1", "stale"), E.flush();
    await q.answerOne("m1", "a1"), E.flush();
    eq("shows the new answer", frames.at(-1), "1|a1");
    eq("never torn", frames.filter(f => f.startsWith("1|") && f !== "1|hidden" && f !== "1|a1"), []);
  });

// A memo with no owner and no reader is dormant; a read from outside computes it fresh.
test("unread unowned memo: outside read computes fresh", async E => {
  const [s, setS] = E.createSignal(1, "s");
  let runs = 0;
  const d = E.createMemo(() => (runs++, s() * 2), "d");
  let dispose;
  E.createRoot(x => {
    dispose = x;
    E.createRenderEffect(() => d(), () => {});
  });
  E.flush();
  const r0 = runs;
  dispose();
  E.flush();
  setS(5);
  E.flush();
  eq("asleep: the write does not run it", runs, r0);
  eq("outside read is fresh", d(), 10);
});

// The flush that retires the last reader also mounts another: the question stays
// asked (no re-ask), and the landing waits only on it.
test("reader handover in one flush keeps the question", async E => {
  const q = server("q");
  const [c, setC] = E.createSignal(0, "c");
  const [show, setShow] = E.createSignal(false, "show");
  const [direct, setDirect] = E.createSignal(true, "direct");
  const frames = [];
  E.createRoot(() => {
    const details = E.createMemo(() => q(`d${c()}`), "details");
    const copy = E.createMemo(() => details(), "copy");
    view(E, [c, () => (direct() ? details() : "gone"), () => (show() ? copy() : "hidden")], v => v.join("|"), f => frames.push(f));
  });
  E.flush();
  await q.answer("d0", "x0"), E.flush();
  q.take();
  setC(1);
  E.flush();
  setShow(true);
  setDirect(false);
  E.flush();
  eq("asked once", q.take(), ["d1"]);
  await q.answer("d1", "x1"), E.flush();
  eq("lands", frames.at(-1), "1|gone|x1");
});

// The flush that retires the last reader of a held flight also reads it again
// through a released memo, in separate effects: the hold still waits on it
// (the next display's computes are run before letting the question go).
test("handover through a released memo, separate effects", async E => {
  const q = server("q");
  const [c, setC] = E.createSignal(0, "c");
  const [show, setShow] = E.createSignal(true, "show");
  const [direct, setDirect] = E.createSignal(true, "direct");
  const frames = [];
  let details;
  E.createRoot(() => {
    details = E.createMemo(() => q(`d${c()}`), "details");
    const copy = E.createMemo(() => details(), "copy");
    view(E, [c, () => (direct() ? details() : "gone"), () => (show() ? copy() : "hidden")], v => v.join("|"), f => frames.push(f));
  });
  E.flush();
  await q.answer("d0", "x0"), E.flush();
  setShow(false);
  E.flush();
  setC(1);
  E.flush();
  setShow(true);
  setDirect(false);
  E.flush();
  eq("held: count waits with the copy", frames.at(-1), "0|gone|x0");
  await q.answer("d1", "x1"), E.flush();
  eq("lands", frames.at(-1), "1|gone|x1");
  eq("never torn", frames.filter(f => f.startsWith("1|") !== f.endsWith("x1")), []);
});

// Read again with nothing it read changed: its committed value still follows its
// inputs, so it shows at once and asks nothing, even while a hold on them is up.
for (const held of [false, true])
  test(`read again unchanged${held ? ", its input held" : ""}`, async E => {
    const q = server("q");
    const [s, setS] = E.createSignal(0, "s");
    const [show, setShow] = E.createSignal(true, "show");
    const frames = [];
    const m = E.createMemo(() => q(`m${s()}`), "m");
    view(E, [s, () => (show() ? m() : "hidden")], v => v.join("|"), f => frames.push(f));
    E.flush();
    await q.answer("m0", "a0"), E.flush();
    setShow(false);
    E.flush();
    q.take();
    const t = E.action();
    if (held) t.run(() => setS(1)), E.flush();
    setShow(true);
    E.flush();
    eq("shows its committed value at once", frames.at(-1), "0|a0");
    eq("asks only what the hold asks", q.take(), held ? ["m1"] : []);
    t.end();
    if (held) await q.answer("m1", "a1"), E.flush();
    eq("lands", frames.at(-1), held ? "1|a1" : "0|a0");
  });

// The gate extracted into a memo, primed: the gate closes and the source is written
// in one flush. The gate's replacement does not read the memo, so the flush does
// not wait on the memo's new question (F-3); the gate's committed read of it stays
// atomic for any other hold (D-10, D-9).
test("gate memo and write in one flush", async E => {
  const q = server("q");
  const [s, setS] = E.createSignal(0, "s");
  const [show, setShow] = E.createSignal(true, "show");
  const frames = [];
  E.createRoot(() => {
    const m = E.createMemo(() => q(`m${s()}`), "m");
    const gate = E.createMemo(() => (show() ? m() : "hidden"), "gate");
    view(E, [s, gate], v => v.join("|"), f => frames.push(f));
  });
  E.flush();
  await q.answer("m0", "a0"), E.flush();
  setShow(false);
  setS(1);
  E.flush();
  eq("lands without the memo's answer", frames.at(-1), "1|hidden");
  eq("never torn", frames.filter(f => f === "1|a0"), []);
});

// The same with the gate inline in a render effect: its next compute (run in the
// frame, not applied) does not read the memo, so the flush does not wait on it.
test("gate and write in one flush", async E => {
  const [s, setS] = E.createSignal(0, "s");
  const [show, setShow] = E.createSignal(true, "show");
  E.createRoot(() => {
    const m = E.createMemo(() => (s(), new Promise(() => {})), "m");
    E.createRenderEffect(() => (show() ? m() : "hidden"), () => {});
  });
  E.flush();
  setShow(false);
  setS(1);
  E.flush();
  eq("the write lands", s(), 1);
});

// Demand is judged as if this hold alone committed (F-1, F-3, D-9).
// 1: another hold removes the reader. An open action hides the data reader; an
// independent write asks again. For the write's hold the reader still reads the
// memo (the action's removal is not this hold's), so the write waits for it.
// 2: direct handover. One flush hides one reader and shows another of the same
// memo, and writes its input: the incoming reader's next compute reads it.
for (const shape of ["other hold removes the reader", "direct handover"])
  test(`demand as if this hold alone committed: ${shape}`, async E => {
    let answer;
    const pend = new Promise(r => (answer = r));
    const [s, setS] = E.createSignal(0, "s");
    const [show, setShow] = E.createSignal(true, "show");
    let last = null;
    E.createRoot(() => {
      const m = E.createMemo(() => (s() ? pend : "a0"), "m");
      const parts = [s, () => (show() ? m() : "hidden")];
      if (shape === "direct handover") parts.push(() => (show() ? "gone" : m()));
      view(E, parts, v => v.join("|"), f => (last = f));
    });
    E.flush();
    const snap = () => last;
    if (shape === "direct handover") {
      setShow(false);
      setS(1);
      E.flush();
      eq("waits", snap(), "0|a0|gone");
      answer("a1");
      await tick(), E.flush(); // the answer arrives
      eq("lands", snap(), "1|hidden|a1");
    } else {
      const t = E.action();
      t.run(() => setShow(false));
      E.flush();
      setS(1);
      E.flush();
      eq("waits", snap(), "0|a0");
      answer("a1");
      await tick(), E.flush(); // the answer arrives
      eq("the write lands with its answer", snap(), "1|a1");
      t.end();
      E.flush();
      eq("the action lands", snap(), "1|hidden");
    }
  });

const only = process.argv[2];
if (process.env.GROUPED) await runGrouped(T, process.env.ENGINE || "./engine.js", only);
else for (const [name, fn] of Object.entries(T)) {
  if (only && !name.includes(only)) continue;
  console.log(name);
  const E = await fresh(process.env.ENGINE || "./engine.js");
  try { await fn(E); } catch (e) { eq("threw", String(e.stack).split("\n").slice(0, 3).join(" / "), null); }
}
summary();
