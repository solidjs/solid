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
    await t.answer("inner1"); await t.answer("inner1");
    assert.deepEqual(frames, ["b:1", "none:1", "some:1", "child:inner1"]);
  } else {
    await t.answer("inner1"); await t.step(() => setB(1));
    assert.deepEqual(frames, ["some:1", "child:inner1", "b:1"]);
  }
  // COST (reported): the unrelated write changed what this effect shows, and a waiting run is derived again from its
  // node's new screen value (the previous value is an input), so the prepared content is built and asked a second time.
  assert.equal(built, order === "write then answer" ? 2 : 1);
  assert.deepEqual(t.asked, order === "write then answer" ? ["a1", "inner1", "inner1"] : ["a1", "inner1"]);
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

// Any number of independent changes at one render effect: one keeps the waiting run, the others evaluate the effect
// when they publish. Each shows at its own answer, and a synchronous write passes through all of them at once.
for (const N of [2, 3, 5]) test(`${N} requests and a synchronous counter in one render effect`, { skip: OLD }, async () => {
  const t = setup(); const frames = [];
  const sig = Array.from({ length: N }, (_, i) => t.createSignal(0, "s" + i)); const [c, setC] = t.createSignal(0, "count");
  t.createRoot(() => {
    const ms = sig.map(([g], i) => t.createMemo(() => t.ask("r" + i + ":" + g(), g()), "m" + i));
    t.createRenderEffect(() => ms.reduce((a, m) => a + m(), 0) + " count " + c(), v => frames.push(v), "shared");
  });
  for (let i = 0; i < N; i++) await t.answer(); frames.length = 0;
  for (const [, set] of sig) await t.step(() => set(1));
  const before = t.stats.evals;
  for (let k = 1; k <= 3; k++) { await t.step(() => setC(k)); assert.equal(frames.at(-1), "0 count " + k, "the counter shows at once"); }
  assert.equal(t.stats.evals - before, 6, "two evaluations a count, whatever the number of requests");
  frames.length = 0;
  for (let i = N - 1, shown = 1; i >= 0; i--, shown++) { await t.answer("r" + i + ":1"); assert.equal(frames.at(-1), shown + " count 3", "each request shows at its own answer"); }
  assert.equal(t.asked.length, 2 * N, "no request is sent twice");
  assert.equal(t.stats.merges, 0);
  assert.equal(t.debug.owed() + t.debug.open(), 0);
});
