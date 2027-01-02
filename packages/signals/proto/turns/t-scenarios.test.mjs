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
  if (process.env.ADOPT) assert.deepEqual(t.asked, ["badge(2,false)", "badge(0,true)"], "demonstration: the hold's outstanding request is adopted when its turn comes");
  else assert.deepEqual(t.asked, ["badge(2,false)", "badge(0,true)", "badge(2,false)"], "the hold's request is sent twice (the stated cost)");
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

// Ryan, 2027-01-01: provisionally, the last published memo value is a legitimate prev, including an observed value.
// What must hold: the observation pass runs once per flip of what it observes, not once per write.
test("observation + prev: prev is the last published value; a second write does not repeat the observation pass", async () => {
  const t = setup();
  const [id, setId] = t.createSignal(0, "id");
  let screenRuns = 0;
  t.createRoot(() => {
    const result = t.createMemo(prev => {
      if (t.isPending(id)) { screenRuns++; return "checking (was " + prev + ")"; }
      return t.ask("details" + id() + " after " + prev);
    }, "result");
    t.show(() => result());
  });
  await t.answer(); t.asked.length = 0; screenRuns = 0;
  await t.step(() => setId(2));
  assert.equal(t.screen(), "checking (was details0 after undefined)");
  await t.step(() => setId(3));
  assert.equal(t.screen(), "checking (was details0 after undefined)", "no second observation pass: nothing it observes changed");
  assert.equal(screenRuns, 1);
  assert.deepEqual(t.asked, ["details2 after details0 after undefined", "details3 after checking (was details0 after undefined)"]);
  await t.answer();
  assert.equal(t.screen(), "details3 after checking (was details0 after undefined)");
});

test("observation subscriptions end with the reader's runs", async () => {
  const t = setup();
  const [id, setId] = t.createSignal(0, "id"), [on, setOn] = t.createSignal(true, "on");
  let data;
  t.createRoot(() => {
    data = t.createMemo(() => t.ask("d" + id()), "data");
    const gate = t.keyed(on, () => { const x = t.text(() => (t.isPending(data) ? "busy" : "idle")); const y = t.text(() => t.latest(id)); return { render: () => x.render() + "/" + y.render() }; }, "gate");
    t.slot(() => gate());
  });
  await t.answer();
  assert.equal(t.screen(), "idle/0");
  assert.deepEqual([t.debug.subscribers(data), t.debug.subscribers(id)], [1, 1]);
  for (let i = 1; i <= 5; i++) { await t.step(() => setId(i)); assert.equal(t.screen(), "busy/" + i); await t.answer(); assert.equal(t.screen(), "idle/" + i); }
  assert.deepEqual([t.debug.subscribers(data), t.debug.subscribers(id)], [1, 1], "evaluating again does not add subscriptions");
  await t.step(() => setOn(false));
  assert.deepEqual([t.debug.subscribers(data), t.debug.subscribers(id)], [0, 0], "removed content leaves none");
  await t.step(() => setId(9)); await t.answer();
  for (let i = 0; i < 3; i++) { await t.step(() => setOn(true)); await t.step(() => setOn(false)); }
  assert.deepEqual([t.debug.subscribers(data), t.debug.subscribers(id)], [0, 0]);
});
