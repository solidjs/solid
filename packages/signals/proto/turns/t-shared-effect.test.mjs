// Two independent changes at one render effect (D-3, D-9): each is shown when it is ready, in either order;
// what one change prepared at the effect survives the other's publication; memos still join (S-12 memo arm).
import { test } from "node:test";
import assert from "node:assert/strict";
import { setup } from "./h.mjs";
const OLD = !!process.env.LEAF_MERGE;

for (const first of ["a1", "b1"]) test(`two requests read by one render effect land at their own times (${first} first)`, { skip: OLD }, async () => {
  const t = setup(); const frames = [];
  const [a, setA] = t.createSignal(0, "a"), [b, setB] = t.createSignal(0, "b");
  t.createRoot(() => {
    const A = t.createMemo(() => t.ask("a" + a(), a()), "A"), B = t.createMemo(() => t.ask("b" + b(), b()), "B");
    t.createRenderEffect(A, v => frames.push("A:" + v), "ea"); t.createRenderEffect(B, v => frames.push("B:" + v), "eb");
    t.createRenderEffect(() => A() + B(), v => frames.push("Sum:" + v), "sum");
  });
  await t.answer(); await t.answer(); frames.length = 0;
  await t.step(() => setA(1)); await t.step(() => setB(1));
  await t.answer(first); frames.push("--"); await t.answer(first === "a1" ? "b1" : "a1");
  assert.deepEqual(frames, first === "a1" ? ["A:1", "Sum:1", "--", "B:1", "Sum:2"] : ["B:1", "Sum:1", "--", "A:1", "Sum:2"]);
  assert.equal(t.stats.merges, 0);
  assert.equal(t.debug.owed() + t.debug.open(), 0);
});

test("a memo over both requests still joins them (unchanged)", async () => {
  const t = setup(); const frames = [];
  const [a, setA] = t.createSignal(0, "a"), [b, setB] = t.createSignal(0, "b");
  t.createRoot(() => {
    const A = t.createMemo(() => t.ask("a" + a(), a()), "A"), B = t.createMemo(() => t.ask("b" + b(), b()), "B");
    const s = t.createMemo(() => A() + B(), "s");
    t.createRenderEffect(A, v => frames.push("A:" + v), "ea"); t.createRenderEffect(B, v => frames.push("B:" + v), "eb");
    t.createRenderEffect(s, v => frames.push("Sum:" + v), "sum");
  });
  await t.answer(); await t.answer(); frames.length = 0;
  await t.step(() => setA(1)); await t.step(() => setB(1));
  await t.answer("a1"); frames.push("--"); await t.answer("b1");
  assert.deepEqual(frames, ["--", "A:1", "B:1", "Sum:2"]);
});

for (const order of ["write then answer", "answer then write"]) test(`content one change prepared at a render effect survives another change's publication (${order})`, { skip: OLD }, async () => {
  const t = setup(); const frames = []; let built = 0;
  const [a, setA] = t.createSignal(0, "a"), [b, setB] = t.createSignal(0, "b");
  t.createRoot(() => {
    const A = t.createMemo(() => t.ask("a" + a(), a()), "A");
    t.createRenderEffect(() => {
      const x = A();
      if (!x) return "none:" + b();
      built++;
      const inner = t.createMemo(() => t.ask("inner" + x, "inner" + x), "inner");
      t.createRenderEffect(inner, v => frames.push("child:" + v), "child");
      return "some:" + x;
    }, v => frames.push(v), "content");
    t.createRenderEffect(b, v => frames.push("b:" + v), "eb");
  });
  await t.answer(); frames.length = 0; t.asked.length = 0;
  await t.step(() => setA(1)); await t.answer("a1");
  if (order === "write then answer") {
    await t.step(() => setB(1));
    assert.deepEqual(frames, ["b:1", "none:1"], "the unrelated write shows at once, on the content that is on screen");
    await t.answer("inner1");
    assert.deepEqual(frames, ["b:1", "none:1", "some:1", "child:inner1"]);
  } else {
    await t.answer("inner1"); await t.step(() => setB(1));
    assert.deepEqual(frames, ["some:1", "child:inner1", "b:1"]);
  }
  assert.equal(built, 1, "the content is built once");
  assert.deepEqual(t.asked, ["a1", "inner1"], "and asks once");
  assert.equal(t.debug.owed() + t.debug.open(), 0);
});

test("a compute that takes its previous value is derived again from what the other change showed", async () => {
  const t = setup(); const frames = [];
  const [a, setA] = t.createSignal(0, "a"), [b, setB] = t.createSignal(0, "b");
  t.createRoot(() => {
    const A = t.createMemo(() => t.ask("a" + a(), a()), "A");
    t.createRenderEffect(prev => (prev === undefined ? 0 : prev) + 1 + (A() + b()) * 0, v => frames.push("n:" + v), "count");
  });
  await t.answer(); frames.length = 0;
  await t.step(() => setA(1)); await t.step(() => setB(1));
  assert.deepEqual(frames, ["n:2"]);
  await t.answer("a1");
  assert.deepEqual(frames, ["n:2", "n:3"], "each shown value follows the one shown before it");
});

// LIMIT (reported): a node has one waiting run and one attempt beside it, so only two independent changes stay apart
// at one render effect. A third joins the second; the two then show together. The first is still independent.
test("three requests read by one render effect: the third change joins the second", { skip: OLD }, async () => {
  const t = setup(); const frames = [];
  const sig = ["a", "b", "c"].map(k => t.createSignal(0, k));
  t.createRoot(() => {
    const ms = sig.map(([g], i) => t.createMemo(() => t.ask("abc"[i] + g(), g()), "ABC"[i]));
    ms.forEach((m, i) => t.createRenderEffect(m, v => frames.push("ABC"[i] + ":" + v), "e" + i));
    t.createRenderEffect(() => ms[0]() + ms[1]() + ms[2](), v => frames.push("Sum:" + v), "sum");
  });
  await t.answer(); await t.answer(); await t.answer(); frames.length = 0;
  for (const [, set] of sig) await t.step(() => set(1));
  await t.answer("a1"); assert.deepEqual(frames, ["A:1", "Sum:1"], "the first shows by itself");
  await t.answer("c1"); assert.deepEqual(frames, ["A:1", "Sum:1"], "the third waits for the second (main shows it now)");
  await t.answer("b1"); assert.deepEqual([...frames.slice(0, 2), ...frames.slice(2, 4).sort(), frames[4]], ["A:1", "Sum:1", "B:1", "C:1", "Sum:3"]);
  assert.equal(t.debug.owed() + t.debug.open(), 0);
});
