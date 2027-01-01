// The eight limitations of main from "Where the complexity in optimism comes from"
// (project files, complexity-2026-12-31/limitations*.spec.tsx), as engine-level tests.
// REQUIRED = the screens that write-up lists as required. Where this file expects
// something else it says so and why.
import { test } from "node:test";
import assert from "node:assert/strict";
import { setup, tick } from "./h.mjs";

test("1. a write under a guess that has not shown", async () => {
  const t = setup();
  const [saved, setSaved] = t.createSignal(1, "saved");
  let setG;
  t.createRoot(() => {
    const [g, sg] = t.createOptimistic(null, "guess"); setG = sg;
    const id = () => g() ?? saved();
    const data = t.createMemo(() => t.ask(id(), "data" + id()), "data");
    t.show(() => `${id()} ${data()}`);
  });
  await t.answer();
  const end = t.hold(() => setG(2)); await tick();
  assert.equal(t.screen(), "1 data1");
  await t.step(() => setSaved(3));
  assert.equal(t.screen(), "1 data1", "REQUIRED: the write waits (main shows 3 data1)");
  await t.answer();
  assert.equal(t.screen(), "2 data2");
  await end();
  assert.equal(t.screen(), "2 data2");
  await t.answer();
  assert.equal(t.screen(), "3 data3");
});

for (const memo of [false, true]) test(`2. guessed content while a write's content is loading${memo ? " (memo)" : ""}`, async () => {
  const t = setup();
  const [saved, setSaved] = t.createSignal(1, "saved");
  let setG;
  t.createRoot(() => {
    const [g, sg] = t.createOptimistic(null, "guess"); setG = sg;
    const f = () => g() ?? saved();
    const page = memo ? t.createMemo(f, "page") : f;
    t.show(() => page());
    t.slot(t.keyed(page, p => ({ d: t.Detail(p), render() { return `page ${p} ${this.d.render()}`; } }), "show"));
  });
  await t.answer();
  assert.equal(t.screen(), "1 | page 1 [data1]");
  await t.step(() => setSaved(2));
  assert.equal(t.screen(), "1 | page 1 [data1]");
  const end = t.hold(() => setG(3)); await tick();
  assert.equal(t.screen(), "1 | page 1 [data1]", "REQUIRED: new content never shows before it is ready (main shows page 3 with an empty detail)");
  await t.answer();
  assert.equal(t.screen(), "3 | page 3 [data3]");
  await end();
  assert.equal(t.screen(), "3 | page 3 [data3]");
  await t.answer();
  assert.equal(t.screen(), "2 | page 2 [data2]");
});

test("3. a guess that only the screen's run reads", async () => {
  const t = setup();
  const [open, setOpen] = t.createSignal(false, "open");
  let setD;
  t.createRoot(() => {
    const [d, sd] = t.createOptimistic("text", "draft"); setD = sd;
    const other = t.createMemo(() => t.ask("o" + open()), "other");
    const text = t.createMemo(() => (open() ? "opened" : d()), "text");
    t.show(() => `${text()} ${other()}`);
  });
  await t.answer();
  await t.step(() => setOpen(true));
  assert.equal(t.screen(), "text ofalse");
  const end = t.hold(() => setD("draft")); await tick();
  assert.equal(t.screen(), "draft ofalse", "REQUIRED: the guess shows from its flush (main keeps text)");
  await t.answer();
  assert.equal(t.screen(), "opened otrue");
  await end();
  assert.equal(t.screen(), "opened otrue");
});

test("4. a guess that showed ends on the old input", async () => {
  const t = setup();
  let setId;
  t.createRoot(() => {
    const [id, s] = t.createOptimistic(1, "id"); setId = s;
    const data = t.createMemo(() => t.ask(id(), "data" + id()), "data");
    t.show(() => `${id()} ${data()}`);
  });
  await t.answer();
  const end = t.hold(() => setId(2)); await tick();
  await t.answer();
  assert.equal(t.screen(), "2 data2");
  t.asked.length = 0;
  await end();
  // The write-up lists "1 data1 with no new request" as required. That needs a kept answer,
  // which this design does not have (decided 2027-01-01). S-54 step 4 pins the re-ask.
  assert.equal(t.screen(), "2 data2");
  assert.deepEqual(t.asked, ["1"]);
  await t.answer();
  assert.equal(t.screen(), "1 data1");
});

for (const form of ["5", "5a"]) test(`${form}. a write inside content that a guess is building`, async () => {
  const t = setup();
  const [item, setItem] = t.createSignal("a", "item");
  let setPage;
  t.createRoot(() => {
    const [page, sp] = t.createOptimistic(1, "page"); setPage = sp;
    t.slot(t.keyed(page, p => {
      const inner = t.keyed(item, i => ({ d: t.Detail(form === "5" ? i : item()), render() { return `item ${i} ${this.d.render()}`; } }), "item-show");
      const o = { v: null, render: () => `page ${p} ${o.v ? o.v.render() : ""}` };
      t.createEffect(() => inner(), v => (o.v = v));
      return o;
    }, "page-show"));
  });
  await t.answer();
  assert.equal(t.screen(), "page 1 item a [dataa]");
  const end = t.hold(() => setPage(2)); await tick();
  assert.equal(t.screen(), "page 1 item a [dataa]");
  await t.step(() => setItem("b"));
  assert.equal(t.screen(), "page 1 item a [dataa]", "REQUIRED: whole until ready (main shows page 2, item b [ ])");
  await t.answer(); await t.answer();
  assert.equal(t.screen(), "page 2 item b [datab]");
  await end(); await t.answer();
  assert.equal(t.screen(), "page 1 item b [datab]");
});

test("6. a pending label over content that a write and a guess both build (main freezes)", async () => {
  const t = setup();
  const [q, setQ] = t.createSignal(0, "q"), [saved, setSaved] = t.createSignal(1, "saved");
  let setG;
  t.createRoot(() => {
    const [g, sg] = t.createOptimistic(null, "guess"); setG = sg;
    const key = () => g() ?? saved();
    const a = t.createMemo(() => t.ask("a" + q()), "a"), b = t.createMemo(() => t.ask("b" + q()), "b");
    const Piece = k => t.text(() => `${k} ${k === 1 ? a() : b()}`);
    t.slot(t.createMemo(() => { const k = key(); return t.isPending(k === 1 ? b : () => 0) ? "checking" : t.untrack(() => Piece(k)); }, "hole"));
  });
  await t.answer();
  assert.equal(t.screen(), "1 a0");
  await t.step(() => { setQ(1); setSaved(2); });
  assert.equal(t.screen(), "checking");
  const end = t.hold(() => setG(2)); await tick();
  assert.equal(t.screen(), "checking");
  await t.answer();
  assert.equal(t.screen(), "2 b1", "REQUIRED (main: the page freezes)");
  await end();
  assert.equal(t.screen(), "2 b1");
});

test("7. a guessed row that a write confirms", async () => {
  const t = setup();
  const [items, setItems] = t.createSignal(["a"], "items");
  let setMore;
  t.createRoot(() => {
    const [more, sm] = t.createOptimistic([], "more"); setMore = sm;
    t.slot(t.mapList(() => [...items(), ...more()], x => ({ d: t.Detail(x), render() { return `${x} ${this.d.render()}`; } }), x => x, "for"));
  });
  await t.answer();
  const end = t.hold(() => setMore(["x"]), () => setItems(["a", "x"])); await tick();
  assert.equal(t.screen(), "a [dataa]");
  await t.answer();
  assert.equal(t.screen(), "a [dataa]x [datax]");
  t.asked.length = 0;
  await end();
  assert.equal(t.screen(), "a [dataa]x [datax]");
  assert.deepEqual(t.asked, [], "REQUIRED: the row is not made again (main asks for x again)");
});

test("8. a row's position under a write and a guess", async () => {
  const t = setup();
  const [items, setItems] = t.createSignal(["a", "b"], "items");
  let setMore;
  t.createRoot(() => {
    const [more, sm] = t.createOptimistic([], "more"); setMore = sm;
    const save = t.createMemo(() => t.ask("s" + items().join("")), "save");
    t.slot(t.mapList(() => [...more(), ...items()], (x, i) => t.text(() => `${i()}:${x} `), x => x, "for"));
    t.show(() => save());
  });
  await t.answer();
  assert.equal(t.screen(), "0:a 1:b  | sab");
  await t.step(() => setItems(["b", "a"]));
  assert.equal(t.screen(), "0:a 1:b  | sab");
  const end = t.hold(() => setMore(["x"])); await tick();
  assert.equal(t.screen(), "0:x 1:a 2:b  | sab", "REQUIRED: one frame agrees with itself (main shows 0:x 0:a 1:b)");
  await t.answer();
  assert.equal(t.screen(), "0:x 1:b 2:a  | sba");
  await end();
  assert.equal(t.screen(), "0:b 1:a  | sba");
});
