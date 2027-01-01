import { test } from "node:test";
import assert from "node:assert/strict";
import { setup, tick } from "./h.mjs";

test("S-12 memo arm: a plain write that reaches a held memo joins the hold (contract)", async () => {
  const t = setup();
  const [fixed, setFixed] = t.createSignal(false, "fixed"), [count, setCount] = t.createSignal(0, "count");
  t.createRoot(() => {
    const slow = t.createMemo(() => t.ask("slow" + fixed(), fixed() ? 1 : 0), "slow");
    const selected = t.createMemo(() => (fixed() ? 2 : count()), "selected");
    t.show(() => `${fixed()} ${count()} ${selected()} ${slow()}`);
  });
  await t.answer();
  assert.equal(t.screen(), "false 0 0 0");
  await t.step(() => setFixed(true));
  assert.equal(t.screen(), "false 0 0 0");
  await t.step(() => setCount(1));
  assert.equal(t.screen(), "false 0 0 0");
  await t.answer();
  assert.equal(t.screen(), "true 1 2 1");
});

test("S-12 render-effect arm: a leaf shows the write at once", async () => {
  const t = setup();
  const [show, setShow] = t.createSignal(true), [count, setCount] = t.createSignal(0);
  t.createRoot(() => {
    const slow = t.createMemo(() => t.ask("slow" + show(), 0));
    t.show(() => (show() ? "Panel " + count() : "hidden"));
    t.show(() => "Count " + count());
    t.show(() => slow());
  });
  await t.answer();
  await t.step(() => setShow(false));
  await t.step(() => setCount(1));
  assert.equal(t.screen(), "Panel 1 | Count 1 | 0");
  await t.answer();
  assert.equal(t.screen(), "hidden | Count 1 | 0");
});

test("S-57 case 1: a plain write that reaches a waiting guess's request reveals with it", async () => {
  const t = setup();
  const [ordinary, setOrdinary] = t.createSignal(0, "ordinary");
  let setView;
  t.createRoot(() => {
    const [view, sv] = t.createOptimistic(() => 1, "view"); setView = sv;
    const label = t.createMemo(() => t.ask(`label(${view()},${ordinary()})`, 1 + view() + ordinary()), "label");
    t.show(() => `${view()} ${ordinary()} ${label()}`);
  });
  await t.answer();
  assert.equal(t.screen(), "1 0 2");
  const end = t.hold(() => setView(5));
  await tick();
  assert.equal(t.screen(), "1 0 2");
  await t.step(() => setOrdinary(10));
  assert.equal(t.screen(), "1 0 2");
  assert.deepEqual(t.open(), ["label(5,0)", "label(5,10)"]);
  await t.answer("label(5,10)");
  assert.equal(t.screen(), "5 10 16");
  await t.answer("label(5,0)");
  assert.equal(t.screen(), "5 10 16");
  await end();
});
