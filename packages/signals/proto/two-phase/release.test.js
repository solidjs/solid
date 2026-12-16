// R1 (F-3): a memo nobody reads any more holds nothing. When its last reader
// goes away it is released: its proposal and flight drop, its links go, and it
// computes again only when something reads it. Cases built before the action
// and while its hold is up.
import { fresh, tick, server, eq, known, summary } from "./harness.js";

const T = {};
const test = (n, f) => (T[n] = f);
const settle = async E => {
  for (let i = 0; i < 4; i++) await tick(), E.flush();
};

// Gating the only reader away from a flight that never answers lets the write land.
for (const when of ["before", "during"])
  test(`gate away from a never-answering memo, built ${when} the hold`, async E => {
    const q = server("q");
    const [s, setS] = E.createSignal(0, "s");
    const [show, setShow] = E.createSignal(true, "show");
    const frames = [];
    const build = () => {
      const m = E.createMemo(() => q(`m${s()}`), "m");
      E.createRenderEffect(() => `${s()}|${show() ? m() : "hidden"}`, f => frames.push(f));
    };
    if (when === "before") build(), E.flush(), await q.answer("m0", "a0"), E.flush();
    const t = E.action();
    t.run(() => setS(1));
    E.flush();
    if (when === "during") build(), E.flush();
    t.end();
    await settle(E);
    eq("the hold waits on the reader's question", frames.at(-1) ?? null, when === "before" ? "0|a0" : null);
    setShow(false);
    await settle(E);
    eq("released: the write lands without the answer", frames.at(-1), "1|hidden");
    eq("nothing more asked", q.take().filter(k => k !== "m0"), ["m1"]);
    // reading again wakes it with the current input
    setShow(true);
    await settle(E);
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
    E.createRenderEffect(() => `${c()}|${direct() ? details() : "gone"}|${show() ? copy() : "hidden"}`, f => frames.push(f));
  });
  E.flush();
  await q.answer("d0", "x0"), E.flush();
  q.take();
  setC(1);
  E.flush();
  setShow(true);
  setDirect(false);
  await settle(E);
  eq("asked once", q.take(), ["d1"]);
  await q.answer("d1", "x1"), E.flush();
  eq("lands", frames.at(-1), "1|gone|x1");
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
    E.createRenderEffect(() => `${s()}|${show() ? m() : "hidden"}`, f => frames.push(f));
    E.flush();
    await q.answer("m0", "a0"), E.flush();
    setShow(false);
    await settle(E);
    q.take();
    const t = E.action();
    if (held) t.run(() => setS(1)), E.flush();
    setShow(true);
    await settle(E);
    eq("shows its committed value at once", frames.at(-1), "0|a0");
    eq("asks only what the hold asks", q.take(), held ? ["m1"] : []);
    t.end();
    if (held) await q.answer("m1", "a1"), E.flush();
    eq("lands", frames.at(-1), held ? "1|a1" : "0|a0");
  });

// Known gap: the gate closes and the source is written in ONE flush. The reader's
// committed link to the memo (D-10, kept until the hold replaces it) still counts
// as a reader, so the memo's new question holds the write it replaces.
test("gate and write in one flush (known gap)", async E => {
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
  await settle(E);
  known("the write lands", s(), 1);
});

const only = process.argv[2];
for (const [name, fn] of Object.entries(T)) {
  if (only && !name.includes(only)) continue;
  console.log(name);
  const E = await fresh(process.env.ENGINE || "./engine.js");
  try { await fn(E); } catch (e) { eq("threw", String(e.stack).split("\n").slice(0, 3).join(" / "), null); }
}
summary();
