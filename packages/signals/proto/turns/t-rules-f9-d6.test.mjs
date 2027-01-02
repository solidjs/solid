import test from "node:test"; import assert from "node:assert/strict";
import { setup } from "./h.mjs";
// D-6 (S-6): a first load starts no hold of its own; uncaught, it holds the change that mounted it.
test("D-6: a keyed page mounted by a held navigation waits with it; never B beside an empty list", async () => {
  const t = setup(); const [id, setId] = t.createSignal("a", "id"); const frames = [];
  t.createRoot(() => {
    const product = t.createMemo(() => t.ask("product:" + id(), id().toUpperCase()), "product");
    let shown = {};
    t.createRenderEffect(() => { const p = product(); const key = id(); const reviews = t.createMemo(() => t.ask("reviews:" + key, key.toUpperCase() + "'s reviews"), "reviews"); t.createRenderEffect(reviews, v => { shown.r = v; frames.push(shown.p + " | " + shown.r); }); return p; }, v => { shown.p = v; });
  });
  await t.answer(); await t.answer();
  assert.deepEqual(frames, ["A | A's reviews"]);
  await t.step(() => setId("b"));
  await t.answer("product:b");
  assert.deepEqual(frames, ["A | A's reviews"], "B is not shown beside an empty list");
  await t.answer("reviews:b");
  assert.equal(frames[frames.length - 1], "B | B's reviews");
  assert.ok(!frames.some(f => f.startsWith("B | A") || f.includes("undefined")), frames.join(", "));
});
// F-9: owned, isPending of a first load does what the read does; unowned it is false
test("F-9: isPending of a first load suspends an owned reader and is false unowned", async () => {
  const t = setup(); const log = []; let data;
  t.createRoot(() => { data = t.createMemo(() => t.ask("d", "v"), "data"); t.createRenderEffect(() => t.isPending(data), v => log.push(v)); });
  await new Promise(r => setTimeout(r, 0));
  assert.deepEqual(log, [], "the owned reader waits with the first load");
  assert.equal(t.isPending(data), false, "unowned: false");
  await t.answer();
  assert.deepEqual(log, [false], "it runs at the commit, where the answer is final");
});
