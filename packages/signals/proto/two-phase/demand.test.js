// Demand is transitive (F-3, D-9): a memo computing a value and the screen needing
// it are independent facts. An outstanding question holds a write only if the
// proposed display still needs its answer: some render effect reads it, directly
// or through memos that are themselves needed. Each case runs as written and, with
// GROUPED=1, in every grouping and order of its bindings. Frames are read right
// after one explicit flush (no answer is needed for any of them).
import { fresh, eq, summary, view, runGrouped } from "./harness.js";

const T = {};
const test = (n, f) => (T[n] = f);
const never = () => new Promise(() => {});

// shape: how the shown value reaches m
const shapes = {
  direct: (E, m) => m,
  copy: (E, m) => E.createMemo(() => m(), "copy"),
  chain: (E, m) => {
    const a = E.createMemo(() => m(), "a");
    return E.createMemo(() => a(), "b");
  },
  diamond: (E, m) => {
    const a = E.createMemo(() => m(), "a");
    const b = E.createMemo(() => m(), "b");
    return E.createMemo(() => (a() === b() ? a() : "torn"), "top");
  }
};
for (const [shape, make] of Object.entries(shapes)) {
  // the only reader gates away while the source is written: nothing needs m's answer
  test(`${shape}: gate away and write in one flush`, async E => {
    const [s, setS] = E.createSignal(0, "s");
    const [show, setShow] = E.createSignal(true, "show");
    let last = null;
    E.createRoot(() => {
      const m = E.createMemo(() => (s() ? never() : "a0"), "m");
      const shown = make(E, m);
      view(E, [s, () => (show() ? shown() : "hidden")], v => v.join("|"), f => (last = f));
    });
    E.flush();
    eq("primed", last, "0|a0");
    setShow(false), setS(1), E.flush();
    eq("lands at once", last, "1|hidden");
  });
  // control: still read, so the write waits
  test(`${shape}: still read, the write waits`, async E => {
    const [s, setS] = E.createSignal(0, "s");
    let last = null;
    E.createRoot(() => {
      const m = E.createMemo(() => (s() ? never() : "a0"), "m");
      const shown = make(E, m);
      view(E, [s, shown], v => v.join("|"), f => (last = f));
    });
    E.flush();
    setS(1), E.flush();
    eq("waits", last, "0|a0");
  });
}
// a diamond where one arm is still shown by another binding: the write waits
test("diamond: one arm still shown elsewhere", async E => {
  const [s, setS] = E.createSignal(0, "s");
  const [show, setShow] = E.createSignal(true, "show");
  let last = null;
  E.createRoot(() => {
    const m = E.createMemo(() => (s() ? never() : "a0"), "m");
    const a = E.createMemo(() => m(), "a");
    const b = E.createMemo(() => m(), "b");
    const top = E.createMemo(() => a() + b(), "top");
    view(E, [s, () => (show() ? top() : "hidden"), b], v => v.join("|"), f => (last = f));
  });
  E.flush();
  setShow(false), setS(1), E.flush();
  eq("waits on b's reader", last, "0|a0a0|a0");
});
// owned memos that were never rendered: computing is not needing
for (const depth of [1, 2])
  test(`owned memo never rendered (depth ${depth})`, async E => {
    const [s, setS] = E.createSignal(0, "s");
    let last = null;
    E.createRoot(() => {
      const m = E.createMemo(() => (s() ? never() : "a0"), "m");
      E.createRenderEffect(() => {
        let x = E.createMemo(() => m(), "owned");
        if (depth > 1) { const y = x; x = E.createMemo(() => y(), "owned2"); }
        return s();
      }, () => {});
      view(E, [s, () => "static"], v => v.join("|"), f => (last = f));
    });
    E.flush();
    setS(1), E.flush();
    eq("lands at once", last, "1|static");
  });
// a top-level memo nothing reads
test("unread top-level memo", async E => {
  const [s, setS] = E.createSignal(0, "s");
  let last = null;
  E.createRoot(() => {
    const m = E.createMemo(() => (s() ? never() : "a0"), "m");
    E.createMemo(() => m(), "unread");
    view(E, [s, () => "static"], v => v.join("|"), f => (last = f));
  });
  E.flush();
  setS(1), E.flush();
  eq("lands at once", last, "1|static");
});

// reviewer (v31): demand lost further down a chain wakes the hold even when an
// unrendered memo keeps the chain subscribed (being subscribed is not being demanded)
for (const depth of [1, 2])
  test(`losing the last shown reader below an unrendered subscriber (depth ${depth})`, async E => {
    const [s, setS] = E.createSignal(0, "s");
    const [show, setShow] = E.createSignal(true, "show");
    let last = null;
    E.createRoot(() => {
      const m = E.createMemo(() => (s() ? never() : "a0"), "m");
      const a = E.createMemo(() => m(), "a");
      const b = depth > 1 ? E.createMemo(() => a(), "b") : a;
      E.createMemo(() => b(), "unrendered");
      view(E, [s, () => (show() ? b() : "hidden")], v => v.join("|"), f => (last = f));
    });
    E.flush();
    setS(1), E.flush();
    eq("waits", last, "0|a0");
    setShow(false), E.flush();
    eq("lands once nothing shown needs it", last, "1|hidden");
  });

// the write landed without the question nothing needed: a reader mounted later
// waits for that answer, never showing the old answer beside the new input (main too)
for (const [shape, make] of Object.entries(shapes))
  test(`${shape}: mounted after the write landed without it`, async E => {
    let answer;
    const pend = new Promise(r => (answer = r));
    const [s, setS] = E.createSignal(0, "s");
    let m, shown;
    E.createRoot(() => {
      m = E.createMemo(() => (s() ? pend : "a0"), "m");
      shown = make(E, m);
    });
    E.flush();
    setS(1), E.flush();
    const frames = [];
    E.createRoot(() => view(E, [s, shown], v => v.join("|"), f => frames.push(f)));
    E.flush();
    // the data binding waits (a separate binding of s alone shows 1 at once)
    const data = () => frames.map(f => f.split("|")[1]).filter(Boolean);
    eq("waits", data(), []);
    answer("a1"), await new Promise(r => setTimeout(r, 0)), E.flush();
    eq("shows the answer", [frames.at(-1), data()], ["1|a1", ["a1"]]);
  });

const only = process.argv[2];
if (process.env.GROUPED) await runGrouped(T, process.env.ENGINE || "./engine.js", only);
else
  for (const [name, fn] of Object.entries(T)) {
    if (only && !name.includes(only)) continue;
    console.log(name);
    const E = await fresh(process.env.ENGINE || "./engine.js");
    try { await fn(E); } catch (e) { eq("threw", String(e.stack).split("\n").slice(0, 3).join(" / "), null); }
  }
summary();
