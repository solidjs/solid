// A reader that switches between latest() and isPending() of the same dependency keeps exactly the subscription it uses.
import test from "node:test";
import assert from "node:assert/strict";
import { setup } from "./h.mjs";

for (const consumedToo of [false, true]) test("reader switches between latest and isPending on one dependency" + (consumedToo ? " (also consumed elsewhere)" : ""), async () => {
  const t = setup();
  const [id, setId] = t.createSignal(0, "id"), [mode, setMode] = t.createSignal("pending", "mode");
  let data, runs = 0;
  t.createRoot(() => {
    data = t.createMemo(() => t.ask("d" + id(), "v" + id()), "data");
    if (consumedToo) t.show(data, "data");
    t.show(() => { runs++; const m = mode(); return m === "pending" ? (t.isPending(data) ? "busy" : "idle") : m === "latest" ? "latest " + t.latest(id) : "none"; });
  });
  await t.answer();
  const scr = s => (consumedToo ? t.screen().split(" | ")[1] : t.screen());
  assert.equal(scr(), "idle");
  assert.deepEqual([t.debug.subscribers(data), t.debug.subscribers(id)], [1, 0]);
  // switch to latest with nothing pending
  await t.step(() => setMode("latest"));
  assert.equal(scr(), "latest 0");
  assert.deepEqual([t.debug.subscribers(data), t.debug.subscribers(id)], [0, 1], "the isPending subscription ended with the run that made it");
  // a hold begins: latest shows the new id at once; no pending observation runs
  let before = runs;
  await t.step(() => setId(1));
  assert.equal(scr(), consumedToo ? "latest 1" : "latest 1");
  if (consumedToo) assert.equal(t.screen().split(" | ")[0], "data v0", "the consumer is held");
  assert.ok(runs - before <= 2, "evaluated " + (runs - before) + " times");
  // switch back to isPending while the request is out
  await t.step(() => setMode("pending"));
  assert.equal(scr(), "busy");
  assert.deepEqual([t.debug.subscribers(data), t.debug.subscribers(id)], [1, 0]);
  // and to latest again, still out
  await t.step(() => setMode("latest"));
  assert.equal(scr(), "latest 1");
  assert.deepEqual([t.debug.subscribers(data), t.debug.subscribers(id)], [0, 1]);
  before = runs;
  await t.answer();
  assert.equal(scr(), "latest 1");
  assert.ok(runs - before <= 1, "the answer does not re-run a latest reader that already shows it: " + (runs - before));
  await t.step(() => setMode("pending"));
  assert.equal(scr(), "idle");
  // switch during the same flush as a write
  await t.step(() => { setId(2); setMode("latest"); });
  if (consumedToo) { // the mode write is part of a held change (F-1): the reader on screen still observes, and reports the hold
    assert.equal(scr(), "busy");
    assert.deepEqual([t.debug.subscribers(data), t.debug.subscribers(id)], [1, 0], "the waiting run's latest() subscribes when its change shows, not before");
    await t.answer();
    assert.deepEqual([t.debug.subscribers(data), t.debug.subscribers(id)], [0, 1]);
  }
  assert.equal(scr(), "latest 2");
  await t.step(() => { setId(3); setMode("pending"); });
  assert.equal(scr(), consumedToo ? "latest 3" : "busy", consumedToo ? "held with the change; the latest reader on screen shows the new id" : "");
  if (consumedToo) { await t.answer(); assert.equal(scr(), "idle"); await t.step(() => setId(4)); assert.equal(scr(), "busy"); }
  await t.step(() => setMode("none"));
  assert.equal(scr(), "none");
  assert.deepEqual([t.debug.subscribers(data), t.debug.subscribers(id)], [0, 0]);
  before = runs;
  await t.answer();
  assert.equal(runs, before, "no subscription, no evaluation");
  assert.equal(t.debug.open(), 0);
  assert.equal(t.debug.owed(), 0);
});

test("one reader uses both latest and isPending of the same dependency, then drops one", async () => {
  const t = setup();
  const [id, setId] = t.createSignal(0, "id"), [both, setBoth] = t.createSignal(true, "both");
  let data;
  t.createRoot(() => {
    data = t.createMemo(() => t.ask("d" + id(), "v" + id()), "data");
    t.show(data, "data");
    t.show(() => (both() ? t.latest(data) + "/" : "") + (t.isPending(data) ? "busy" : "idle"));
  });
  await t.answer();
  assert.equal(t.screen(), "data v0 | v0/idle");
  assert.equal(t.debug.subscribers(data), 1, "one subscription with both bits");
  await t.step(() => setId(1));
  assert.equal(t.screen(), "data v0 | v0/busy");
  await t.step(() => setBoth(false));
  assert.equal(t.screen(), "data v0 | busy");
  await t.answer();
  assert.equal(t.screen(), "data v1 | idle");
  await t.step(() => setBoth(true));
  await t.step(() => setId(2));
  assert.equal(t.screen(), "data v1 | v1/busy");
  await t.answer();
  assert.equal(t.screen(), "data v2 | v2/idle");
  assert.equal(t.debug.subscribers(data), 1);
  assert.equal(t.debug.open(), 0);
});
