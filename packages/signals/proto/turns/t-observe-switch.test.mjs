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

// One reader observes BOTH kinds of one dependency, then stops using one of them. What is checked is what the
// engine does afterwards: the kinds it keeps for the reader, and whether it evaluates the reader at all.
for (const fast of [true, false]) test("a reader that drops one observation kind of a dependency is no longer told about that kind" + (fast ? "" : " (always runs)"), async () => {
  const t = setup(fast ? undefined : { fastPath: false });
  const [id, setId] = t.createSignal(0, "id"), [mode, setMode] = t.createSignal("both", "mode");
  let data, runs = 0;
  t.createRoot(() => {
    data = t.createMemo(() => t.ask("d" + id(), "v" + id()), "data");
    t.show(data, "data"); // a consumer, so that a change of id is held (F-2)
    t.createRenderEffect(() => {
      runs++;
      const m = mode();
      const p = m === "both" || m === "pending" ? t.isPending(data) : "-";
      const l = m === "both" || m === "latest" ? t.latest(data) : "-";
      return p + "/" + l;
    }, () => {}, "reader");
  });
  await t.answer();
  const counts = [];
  const ev = async f => { const b = runs; await f(); return runs - b; };
  assert.deepEqual(t.debug.bits(data, "reader"), ["pending+latest"]);

  // keep latest, drop isPending
  await t.step(() => setMode("latest"));
  assert.deepEqual(t.debug.bits(data, "reader"), ["latest"], "the pending kind ended with the run that used it");
  counts.push(["latest only: a request goes out", await ev(() => t.step(() => setId(1)))]);
  counts.push(["the answer moves the newest value: evaluated once", await ev(() => t.answer())]);
  assert.deepEqual(t.debug.bits(data, "reader"), ["latest"]);

  // both again, then keep isPending, drop latest
  await t.step(() => setMode("both"));
  assert.deepEqual(t.debug.bits(data, "reader"), ["pending+latest"]);
  await t.step(() => setMode("pending"));
  assert.deepEqual(t.debug.bits(data, "reader"), ["pending"], "the latest kind ended with the run that used it");
  counts.push(["pending turns on", await ev(() => t.step(() => setId(2)))]);
  counts.push(["a newer question while already pending changes nothing a pending-only reader observes", await ev(() => t.step(() => setId(3)))]);
  counts.push(["pending turns off with the answer", await ev(() => t.answer())]);
  assert.deepEqual(t.debug.bits(data, "reader"), ["pending"]);

  // drop both
  await t.step(() => setMode("none"));
  assert.deepEqual(t.debug.bits(data, "reader"), []);
  counts.push(["no observation left: never evaluated", await ev(async () => { await t.step(() => setId(4)); await t.answer(); })]);

  // drop a kind while a request is out (the change of mode is not held: the reader does not consume data)
  await t.step(() => setMode("both"));
  await t.step(() => setId(5));
  assert.deepEqual(t.debug.bits(data, "reader"), ["pending+latest"]);
  await t.step(() => setMode("latest"));
  assert.deepEqual(t.debug.bits(data, "reader"), ["latest"]);
  counts.push(["answer after dropping pending mid-request", await ev(() => t.answer())]);
  assert.equal(t.debug.subscribers(data), 1);
  // Evaluations of the reader at each step. The pending-only and the unsubscribed reader are exact. The latest-only
  // reader is evaluated 1 + 2 times for a write and its answer where once would do: latest() also tracks its
  // dependency as an ordinary one, so the held change derives the reader (pending), derives it again at the answer,
  // and the observation pass runs beside that. Recorded as measured, not as the goal.
  // With OBS_TURN=1 (experiment): pending-only reader: two evaluations when the request goes out (the screen's "pending", and the held change's own
  // derivation of what it will show, taken as a turn behind the observation) and none at the answer: "not pending" is
  // published with the change, not after it. Same total as observing the flip after the publication.
  assert.deepEqual(counts.map(c => c[1]), !process.env.OBS_TURN ? [1, 2, 1, 0, 1, 0, 2] : [1, 2, 2, 0, 1, 0, 2], JSON.stringify(counts)); // (round 11: the change's own request reads pending in its own world, so the reader is told at the answer)
});
