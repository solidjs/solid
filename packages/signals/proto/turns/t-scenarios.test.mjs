import { test } from "node:test";
import assert from "node:assert/strict";
import { setup, tick } from "./h.mjs";

test("S-33: a different truth corrects now; a guess that never showed is void", async () => {
  const t = setup();
  const [value, setValue] = t.createSignal(0, "value");
  let setDouble;
  t.createRoot(() => {
    const [double, sd] = t.createOptimistic(() => t.ask(`double(${1 + value()})`, 1 + value()), "double"); setDouble = sd;
    const related = t.createMemo(() => t.ask(`related(${1 + double()})`, 1 + double()), "related");
    t.show(() => `double ${double()} | related ${related()}`);
    t.show(() => t.latest(double), "latest");
    t.show(() => t.isPending(double), "pending");
  });
  await t.answer(); await t.answer();
  assert.equal(t.screen(), "double 1 | related 2 | latest 1 | pending false");
  await t.step(() => { setValue(1); setDouble(3); });
  assert.equal(t.screen(), "double 1 | related 2 | latest 3 | pending true");
  await t.answer("double(2)");
  assert.equal(t.screen(), "double 1 | related 2 | latest 2 | pending true");
  assert.ok(t.open().includes("related(3)"), "related re-asks from 2 now: " + t.open());
  await t.answer("related(4)");
  assert.equal(t.screen(), "double 1 | related 2 | latest 2 | pending true", "the obsolete answer is inert");
  await t.answer("related(3)");
  assert.equal(t.screen(), "double 2 | related 3 | latest 2 | pending false");
});

test("S-35: the body's end corrects a guess nothing authoritative is answering", async () => {
  const t = setup();
  let setG;
  t.createRoot(() => {
    const [g, s] = t.createOptimistic(1, "guess"); setG = s;
    const data = t.createMemo(() => t.ask("d" + g(), "d" + g()), "data");
    t.show(() => `${g()} ${data()}`);
    t.show(() => t.latest(g), "latest");
    t.show(() => t.isPending(g), "pending");
  });
  await t.answer();
  const end = t.hold(() => setG(5));
  await tick(); await t.answer("d5");
  assert.equal(t.screen(), "5 d5 | latest 5 | pending false");
  await end();
  assert.equal(t.screen(), "5 d5 | latest 1 | pending true", "display unchanged until the commit");
  await t.answer("d1");
  assert.equal(t.screen(), "1 d1 | latest 1 | pending false");
});

test("S-44: an outside input change under a guess is held with the guess's hold", async () => {
  const t = setup();
  const [sel, setSel] = t.createSignal(3, "sel");
  let setComments, comments;
  t.createRoot(() => {
    const [c, s] = t.createOptimistic(() => t.ask(`comments(${1 + sel()})`, 1 + sel()), "comments"); setComments = s; comments = c;
    t.show(() => `sel ${sel()} | comments ${c()}`);
    t.show(() => t.latest(c), "latest");
    t.show(() => t.isPending(c), "pending");
  });
  await t.answer();
  assert.equal(t.screen(), "sel 3 | comments 4 | latest 4 | pending false");
  let endPost;
  t.action(function* () { setComments(9); yield new Promise(r => (endPost = r)); t.refresh(comments); })();
  await tick();
  assert.equal(t.screen(), "sel 3 | comments 9 | latest 9 | pending false");
  await t.step(() => setSel(1));
  assert.equal(t.screen(), "sel 3 | comments 9 | latest 9 | pending true");
  await t.answer("comments(2)");
  assert.equal(t.screen(), "sel 3 | comments 9 | latest 9 | pending true", "no sel 1 frame before the post settles");
  endPost(); await tick(); t.flush(); await tick();
  assert.equal(t.screen(), "sel 3 | comments 9 | latest 9 | pending true");
  await t.answer("comments(2)");
  assert.equal(t.screen(), "sel 1 | comments 2 | latest 2 | pending false");
});

for (const badgeFirst of [false, true]) test(`S-51: a request keyed on isPending, badge declared ${badgeFirst ? "first" : "last"}`, async () => {
  const t = setup();
  const [id, setId] = t.createSignal(0, "id");
  t.createRoot(() => {
    let details, badge;
    const mkD = () => (details = t.createMemo(() => t.ask(`details(${1 + id()})`, 1 + id()), "details"));
    const mkB = () => (badge = t.createMemo(() => t.ask(`badge(${1 + id() + t.isPending(id)})`, 1 + id() + t.isPending(id)), "badge"));
    if (badgeFirst) { mkB(); mkD(); } else { mkD(); mkB(); }
    t.show(() => `id ${id()} | details ${details()} | pending ${t.isPending(id)} | badge ${badge()}`);
  });
  await t.answer();
  assert.equal(t.screen(), "id 0 | details 1 | pending false | badge 1");
  t.asked.length = 0;
  await t.step(() => setId(2));
  assert.equal(t.screen(), "id 0 | details 1 | pending false | badge 1");
  await t.answer("details(3)");
  assert.equal(t.screen(), "id 0 | details 1 | pending false | badge 1");
  await t.answer("badge(2)");
  assert.equal(t.screen(), "id 0 | details 1 | pending true | badge 2", "the verdict and the screen's badge in one frame");
  await t.answer("badge(3)");
  assert.equal(t.screen(), "id 2 | details 3 | pending false | badge 3");
  assert.deepEqual([...t.asked].sort(), ["badge(2)", "badge(3)", "details(3)"], "one request at a time on the badge, none repeated");
});

test("S-51 alone: the badge is the only thing waiting", async () => {
  const t = setup();
  const [id, setId] = t.createSignal(0, "id");
  t.createRoot(() => {
    const badge = t.createMemo(() => t.ask(`badge(${id()},${t.isPending(id)})`), "badge");
    t.show(() => `${id()} ${t.isPending(id)} ${badge()}`);
  });
  await t.answer(); t.asked.length = 0;
  await t.step(() => setId(2));
  assert.equal(t.screen(), "0 false badge(0,false)");
  await t.answer("badge(0,true)");
  assert.equal(t.screen(), "0 true badge(0,true)");
  await t.answer("badge(2,false)");
  assert.equal(t.screen(), "2 false badge(2,false)");
  assert.deepEqual(t.asked, ["badge(2,false)", "badge(0,true)", "badge(2,false)"], "the hold's request is sent twice (the stated cost)");
});

for (const form of ["inline", "verdict memo", "helper", "prev"]) test(`observation: isPending(id) ? "checking" : fetchDetails(id()) — ${form}`, async () => {
  const t = setup();
  const [id, setId] = t.createSignal(0, "id");
  let runs = 0;
  t.createRoot(() => {
    const busy = t.createMemo(() => t.isPending(id), "busy");
    const helper = () => (t.isPending(id) ? "checking" : t.ask("details" + id()));
    const result = t.createMemo(prev => {
      runs++;
      if (form === "inline") return t.isPending(id) ? "checking" : t.ask("details" + id());
      if (form === "verdict memo") return busy() ? "checking" : t.ask("details" + id());
      if (form === "helper") return helper();
      return t.isPending(id) ? "checking (was " + prev + ")" : t.ask("details" + id() + " after " + prev);
    }, "result");
    t.show(() => result());
  });
  await t.answer(); t.asked.length = 0;
  const first = t.screen();
  await t.step(() => setId(2));
  assert.equal(t.screen(), form === "prev" ? `checking (was ${first})` : "checking");
  assert.equal(t.asked.length, 1, "one request, although the screen's value changed under it: " + t.asked);
  await t.answer();
  assert.equal(t.screen(), form === "prev" ? `details2 after ${first}` : "details2");
  assert.equal(t.asked.length, 1);
});

test("observation: a cache hit is never pending", async () => {
  const t = setup();
  const [id, setId] = t.createSignal(0);
  const seen = [];
  t.createRoot(() => {
    const result = t.createMemo(() => (t.isPending(id) ? "checking" : "cached" + id()));
    t.show(() => result());
    t.createEffect(() => result(), v => seen.push(v));
  });
  await t.step(() => setId(2));
  assert.equal(t.screen(), "cached2");
  assert.deepEqual(seen, ["cached0", "cached2"], "checking never reaches the screen");
});

test("S-54: isPending of a ready answer the frame still holds", async () => {
  const t = setup();
  let setA, setB;
  t.createRoot(() => {
    const [a, sa] = t.createOptimistic(0, "a"), [b, sb] = t.createOptimistic(0, "b"); setA = sa; setB = sb;
    const left = t.createMemo(() => t.ask(`left(${1 + a()})`, 1 + a()), "left");
    const right = t.createMemo(() => t.ask(`right(${1 + b()})`, 1 + b()), "right");
    const total = t.createMemo(() => 1 + left() + right(), "total");
    t.show(() => `left ${left()} | total ${total()}`);
    t.show(() => t.isPending(left), "pending");
  });
  await t.answer();
  assert.equal(t.screen(), "left 1 | total 3 | pending false");
  const end = t.hold(() => { setA(1); setB(1); });
  await tick();
  assert.equal(t.screen(), "left 1 | total 3 | pending true");
  await t.answer("left(2)");
  assert.equal(t.screen(), "left 1 | total 3 | pending true");
  await t.answer("right(2)");
  assert.equal(t.screen(), "left 2 | total 5 | pending false");
  await end();
  assert.equal(t.screen(), "left 2 | total 5 | pending true", "the guesses revert and both ask again");
  await t.answer();
  assert.equal(t.screen(), "left 1 | total 3 | pending false");
});

// NOT a contract. This records what the prototype does, so the report can state it exactly.
// After "checking" is on the screen, the waiting run is evaluated again for a reason of its own
// (a second write to id). Its prev is then the screen's value, which is the observed "checking" text,
// not the last answer. Keeping the last answer for it would take another value slot.
test("observation + prev: a second write while \"checking\" shows gives prev = the observed value (known leak)", async () => {
  const t = setup();
  const [id, setId] = t.createSignal(0, "id");
  t.createRoot(() => {
    const result = t.createMemo(prev => (t.isPending(id) ? "checking (was " + prev + ")" : t.ask("details" + id() + " after " + prev)), "result");
    t.show(() => result());
  });
  await t.answer(); t.asked.length = 0;
  const first = t.screen();
  await t.step(() => setId(2));
  assert.equal(t.screen(), `checking (was ${first})`);
  await t.step(() => setId(3));
  console.log("      prev-leak screen:", t.screen(), "| asked:", JSON.stringify(t.asked));
  await t.answer();
  console.log("      prev-leak end:", t.screen(), "| asked:", JSON.stringify(t.asked));
  assert.ok(t.screen().startsWith("details3 after "));
});
