// A keyed optimistic store with a projection, assembled from the prototype's own parts:
// the list of ids is one guessable value, every field of every row is another (the point of
// write, D-33 / S-59). This is NOT a port of createOptimisticStore or createProjection.
import { test } from "node:test";
import assert from "node:assert/strict";
import { setup, tick } from "./h.mjs";

const sameIds = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);
function todos(t, { summary = false } = {}) {
  let server = [{ id: 1, done: false }, { id: 2, done: false }, { id: 3, done: false }];
  const fields = new Map();
  let source, ids, setIds, built = [];
  const [filter, setFilter] = t.createSignal("all", "filter");
  const field = (id, name) => {
    const k = id + "." + name;
    if (!fields.has(k)) fields.set(k, t.unowned(() => t.createOptimistic(() => source().find(x => x.id === id)?.[name], k)));
    return fields.get(k);
  };
  t.createRoot(() => {
    source = t.createMemo(() => t.ask("todos", undefined).then(() => server.map(x => ({ ...x }))), "source");
    [ids, setIds] = t.createOptimistic(() => source().map(x => x.id), "ids", sameIds);
    // the projection: the visible ids, by the filter
    const visible = t.createMemo(() => ids().filter(id => filter() === "all" || !field(id, "done")[0]()), "visible", sameIds);
    const remaining = t.createMemo(() => ids().filter(id => !field(id, "done")[0]()).length, "remaining");
    const sum = summary ? t.createMemo(() => t.ask("summary" + remaining(), "s" + remaining()), "summary") : null;
    t.slot(t.mapList(visible, id => {
      built.push(id);
      return t.text(() => `[${id}${field(id, "done")[0]() ? " ✓" : ""}${field(id, "saving")[0]() ? " saving" : ""}${field(id, "error")[0]() ? " retry" : ""}]`);
    }, id => id, "rows"));
    t.show(() => remaining() + " left" + (sum ? " · " + sum() : ""));
  });
  const toggle = t.action(function* (id, fail) {
    field(id, "done")[1](true); field(id, "saving")[1](true);
    yield t.ask("save" + id).then(() => { const row = server.find(x => x.id === id); if (fail) row.error = true; else row.done = true; });
    t.refresh(source);
  });
  const add = t.action(function* (id) {
    setIds([...ids(), id]); field(id, "done")[1](false); field(id, "saving")[1](true);
    yield t.ask("save" + id).then(() => server.push({ id, done: false }));
    t.refresh(source);
  });
  return { toggle, add, built, setFilter };
}

test("store: toggle, add from a second action, confirmations are silent, rows are not rebuilt", async () => {
  const t = setup();
  const s = todos(t);
  await t.answer();
  assert.equal(t.screen(), "[1][2][3] | 3 left");
  s.toggle(2); await tick();
  assert.equal(t.screen(), "[1][2 ✓ saving][3] | 2 left");
  s.add(9); await tick();
  assert.equal(t.screen(), "[1][2 ✓ saving][3][9 saving] | 3 left");
  await t.answer("save2");
  assert.equal(t.screen(), "[1][2 ✓ saving][3][9 saving] | 3 left", "the re-ask is quiet");
  await t.answer("todos");
  assert.equal(t.screen(), "[1][2 ✓][3][9 saving] | 3 left", "the older answer does not remove the newer guess's row (D-35)");
  await t.answer("save9"); await t.answer("todos");
  assert.equal(t.screen(), "[1][2 ✓][3][9] | 3 left");
  assert.deepEqual(s.built, [1, 2, 3, 9], "no row was built twice");
});

test("store: a failed save rolls the row back, the other action's guess stays", async () => {
  const t = setup();
  const s = todos(t);
  await t.answer();
  s.toggle(2, true); await tick();
  s.add(9); await tick();
  await t.answer("save2"); await t.answer("todos");
  assert.equal(t.screen(), "[1][2 retry][3][9 saving] | 4 left");
  await t.answer("save9"); await t.answer("todos");
  assert.equal(t.screen(), "[1][2 retry][3][9] | 4 left");
  assert.deepEqual(s.built, [1, 2, 3, 9]);
});

test("store: the projection filters a guessed row out and a rollback brings it back", async () => {
  const t = setup();
  const s = todos(t);
  await t.answer();
  await t.step(() => s.setFilter("active"));
  s.toggle(2, true); await tick();
  assert.equal(t.screen(), "[1][3] | 2 left");
  await t.answer("save2"); await t.answer("todos");
  assert.equal(t.screen(), "[1][2 retry][3] | 3 left");
});

test("store with a request downstream: two actions merge where they meet; an unshown guess is void", async () => {
  const t = setup();
  const s = todos(t, { summary: true });
  await t.answer(); await t.answer();
  assert.equal(t.screen(), "[1][2][3] | 3 left · s3");
  s.toggle(2); await tick();
  assert.equal(t.screen(), "[1][2][3] | 3 left · s3", "the guess waits for the summary it changes");
  s.toggle(3); await tick();
  assert.equal(t.screen(), "[1][2][3] | 3 left · s3");
  assert.ok(t.open().includes("summary1"));
  await t.answer("save2"); await t.answer("todos");
  assert.equal(t.screen(), "[1][2][3] | 3 left · s3", "confirmed beneath, still waiting");
  await t.answer("summary1");
  assert.equal(t.screen(), "[1][2 ✓][3 ✓ saving] | 1 left · s1");
  await t.answer("save3"); await t.answer("todos");
  assert.equal(t.screen(), "[1][2 ✓][3 ✓] | 1 left · s1");
  assert.deepEqual(s.built, [1, 2, 3]);
});

test("store with a request downstream: the first save is refused before anything showed", async () => {
  const t = setup();
  const s = todos(t, { summary: true });
  await t.answer(); await t.answer();
  s.toggle(2, true); await tick();
  s.toggle(3); await tick();
  await t.answer("save2"); await t.answer("todos");
  assert.equal(t.screen(), "[1][2 retry][3] | 3 left · s3", "the server's own change to row 2 shows; its guess never did");
  assert.ok(t.open().includes("summary2"), "the change is row 3 alone now: " + t.open());
  await t.answer("summary2");
  assert.equal(t.screen(), "[1][2 retry][3 ✓ saving] | 2 left · s2");
});
