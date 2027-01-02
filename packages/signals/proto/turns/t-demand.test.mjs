// F-2 / D-3: a change waits only for requests that a render effect would consume. A memo no render effect reads holds nothing.
import test from "node:test";
import assert from "node:assert/strict";
import { setup } from "./h.mjs";

test("a request nobody on screen consumes does not hold the change", async () => {
  const t = setup();
  const [q, setQ] = t.createSignal(0, "q"), [k, setK] = t.createSignal(0, "k");
  let spare;
  t.createRoot(() => {
    const data = t.createMemo(() => t.ask("data" + q()), "data");
    spare = t.createMemo(() => t.ask("spare" + q()), "spare");
    t.show(data, "data"); t.show(k, "k");
  });
  await t.answer();
  assert.equal(t.screen(), "data data0 | k 0");
  await t.step(() => { setQ(1); setK(1); });
  assert.equal(t.screen(), "data data0 | k 0", "held: data is consumed");
  await t.answer("data1");
  assert.equal(t.screen(), "data data1 | k 1", "shown although spare1 has not answered");
  assert.deepEqual(t.open(), ["spare1"]);
  await t.answer();
  assert.equal(t.debug.open(), 0);
  assert.equal(t.asked.filter(x => x === "spare1").length, 1, "asked once");
});

test("a later reader of that request waits for it and never sees the stale answer (D-1)", async () => {
  const t = setup();
  const [q, setQ] = t.createSignal(0, "q"), [on, setOn] = t.createSignal(false, "on");
  t.createRoot(() => {
    const spare = t.createMemo(() => t.ask("spare" + q()), "spare");
    t.show(q, "q");
    t.slot(t.keyed(on, () => t.text(() => spare()), "gate"));
  });
  await t.answer();
  await t.step(() => setQ(1));
  assert.equal(t.screen(), "q 1 | ", "nothing consumes spare: the write shows at once");
  await t.step(() => setOn(true));
  assert.equal(t.screen(), "q 1 | ", "the new content waits for spare1");
  await t.answer("spare1");
  assert.equal(t.screen(), "q 1 | spare1");
  assert.equal(t.asked.filter(x => x === "spare1").length, 1);
  assert.equal(t.debug.open(), 0);
});

test("isPending of a request nobody consumes is true until it answers", async () => {
  const t = setup();
  const [q, setQ] = t.createSignal(0, "q");
  t.createRoot(() => {
    const spare = t.createMemo(() => t.ask("spare" + q()), "spare");
    t.show(q, "q"); t.show(() => (t.isPending(spare) ? "busy" : "idle"));
  });
  await t.answer();
  assert.equal(t.screen(), "q 0 | idle");
  await t.step(() => setQ(1));
  assert.equal(t.screen(), "q 1 | busy");
  await t.step(() => setQ(2));
  assert.equal(t.screen(), "q 2 | busy");
  await t.answer();
  assert.equal(t.screen(), "q 2 | idle");
  assert.equal(t.debug.open(), 0);
});

test("a second write while the unconsumed request is out asks for the new input and drops the old", async () => {
  const t = setup();
  const [q, setQ] = t.createSignal(0, "q"), [on, setOn] = t.createSignal(false, "on");
  t.createRoot(() => {
    const spare = t.createMemo(() => t.ask("spare" + q()), "spare");
    t.show(q, "q");
    t.slot(t.keyed(on, () => t.text(() => spare()), "gate"));
  });
  await t.answer();
  await t.step(() => setQ(1));
  await t.step(() => setQ(2));
  assert.equal(t.screen(), "q 2 | ");
  await t.answer("spare1");
  await t.step(() => setOn(true));
  assert.equal(t.screen(), "q 2 | ", "spare1 is not the answer for q 2");
  await t.answer("spare2");
  assert.equal(t.screen(), "q 2 | spare2");
  assert.equal(t.debug.open(), 0);
});

test("refresh while the answer is out waits for it and re-asks once (#5094, PR #5101); an action's refresh asks at once", async () => {
  const t = setup();
  let server = 0, data;
  t.createRoot(() => { data = t.createMemo(() => t.ask("d" + server, "v" + server), "data"); t.show(data, "data"); t.show(() => (t.isPending(data) ? "busy" : "idle")); });
  await t.answer();
  assert.equal(t.screen(), "data v0 | idle");
  server = 1; await t.step(() => t.refresh(data));
  server = 2; await t.step(() => t.refresh(data));
  server = 3; await t.step(() => t.refresh(data));
  assert.deepEqual(t.asked, ["d0", "d1"], "the second and third wait for the answer that is out");
  assert.equal(t.screen(), "data v0 | idle", "a refresh is quiet (F-9)");
  await t.answer("d1");
  assert.equal(t.screen(), "data v1 | idle", "the answer in flight is shown");
  assert.deepEqual(t.asked, ["d0", "d1", "d3"], "one re-ask for both");
  await t.answer("d3");
  assert.equal(t.screen(), "data v3 | idle");
  assert.deepEqual(t.asked, ["d0", "d1", "d3"], "nothing is owed after it");
  // inside an action: at once, in the action's hold (D-31)
  server = 4; await t.step(() => t.refresh(data));
  server = 5; const end = t.hold(() => t.refresh(data));
  await t.step(() => {});
  assert.deepEqual(t.asked, ["d0", "d1", "d3", "d4", "d5"]);
  await t.answer(); await end(); await t.answer();
  assert.equal(t.screen(), "data v5 | idle");
  assert.equal(t.debug.open(), 0);
});
