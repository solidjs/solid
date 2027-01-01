import { test } from "node:test";
import assert from "node:assert/strict";
import { setup, tick } from "./h.mjs";

// CategoryDisplay: tests/createOptimistic.test.ts "action pattern: setOptimistic -> yield api -> refresh"
function category(t) {
  let db = "News", set, cat, pend = [];
  const api = {};
  t.createRoot(() => {
    const userCategory = t.createMemo(() => t.ask("user", undefined).then(() => db), "userCategory");
    const [c, s] = t.createOptimistic(() => userCategory(), "category"); set = s; cat = c;
    const articles = t.createMemo(() => t.ask("articles:" + c(), c() + " articles"), "articles");
    t.show(() => c());
    t.show(() => articles());
    t.show(() => (t.isPending(articles) ? "pending" : "idle"));
    t.createEffect(() => t.isPending(articles), v => pend.push(v));
    api.userCategory = userCategory;
  });
  const choose = t.action(function* (next) {
    set(next);
    yield t.ask("save:" + next).then(() => (db = next));
    t.refresh(api.userCategory);
  });
  return { choose, pend, setDb: v => (db = v) };
}

test("category: the guess shows with its own articles while the save continues", async () => {
  const t = setup();
  const c = category(t);
  await t.answer(); await t.answer();
  assert.equal(t.screen(), "News | News articles | idle");
  c.choose("Finance"); await tick();
  assert.equal(t.screen(), "News | News articles | pending", "never Finance beside News articles");
  await t.answer("articles:Finance");
  assert.equal(t.screen(), "Finance | Finance articles | idle", "shows at the articles' answer, not the save's");
  await t.answer("save:Finance");
  assert.equal(t.screen(), "Finance | Finance articles | idle");
  assert.deepEqual(t.open(), ["user"], "only the confirming re-ask is out");
  await t.answer("user");
  assert.equal(t.screen(), "Finance | Finance articles | idle");
  assert.deepEqual(t.asked.filter(k => k.startsWith("articles")), ["articles:News", "articles:Finance"], "confirmation asks nothing downstream");
  assert.deepEqual(c.pend, [false, true, false], "no second pending flicker in the refresh phase");
});

test("category: a mismatch corrects at the commit, one frame", async () => {
  const t = setup();
  const c = category(t);
  await t.answer(); await t.answer();
  c.choose("Finance"); await tick();
  await t.answer("articles:Finance");
  c.setDb("Sports"); // the server decides otherwise
  await t.answer("save:Finance"); c.setDb("Sports");
  await t.answer("user");
  assert.equal(t.screen(), "Finance | Finance articles | pending", "the screen keeps the guess until the correction is ready");
  await t.answer("articles:Sports");
  assert.equal(t.screen(), "Sports | Sports articles | idle");
});

test("category: rapid News -> Finance -> Sports", async () => {
  const t = setup();
  const c = category(t);
  await t.answer(); await t.answer();
  c.choose("Finance"); await tick();
  c.choose("Sports"); await tick();
  assert.equal(t.screen(), "News | News articles | pending");
  await t.answer("articles:Finance");
  assert.equal(t.screen(), "News | News articles | pending", "the superseded guess's articles show nothing");
  await t.answer("articles:Sports");
  assert.equal(t.screen(), "Sports | Sports articles | idle");
  await t.answer("save:Finance");
  await t.answer("user");
  assert.equal(t.screen(), "Sports | Sports articles | idle", "an older action's answer never corrects a newer guess (S-34)");
  await t.answer("save:Sports");
  await t.answer("user");
  assert.equal(t.screen(), "Sports | Sports articles | idle");
  assert.equal(t.asked.filter(k => k === "articles:Sports").length, 1);
});

test("category: second action after the first guess showed, first save still out", async () => {
  const t = setup();
  const c = category(t);
  await t.answer(); await t.answer();
  c.choose("Finance"); await tick();
  await t.answer("articles:Finance");
  assert.equal(t.screen(), "Finance | Finance articles | idle");
  c.choose("Sports"); await tick();
  assert.equal(t.screen(), "Finance | Finance articles | pending");
  assert.equal(c.pend.at(-1), true);
  await t.answer("articles:Sports");
  assert.equal(t.screen(), "Sports | Sports articles | idle");
  await t.answer(k => k.startsWith("save")); await t.answer("user"); await t.answer("user");
  assert.equal(t.screen(), "Sports | Sports articles | idle");
});

test("category: the articles never answer; nothing else is stuck", async () => {
  const t = setup();
  const c = category(t);
  const [n, setN] = t.createSignal(0);
  t.createRoot(() => t.show(() => "n" + n()));
  await t.answer(); await t.answer();
  c.choose("Finance"); await tick();
  await t.step(() => setN(1));
  assert.equal(t.screen(), "News | News articles | pending | n1", "an unrelated write shows");
  await t.answer("save:Finance"); await t.answer("user");
  assert.equal(t.screen(), "News | News articles | pending | n1");
  c.choose("Sports"); await tick();
  await t.answer("articles:Sports");
  assert.equal(t.screen(), "Sports | Sports articles | idle | n1", "a later guess replaces the hung question");
});

// The overlap the design takes turns on: an action's own plain write behind its waiting guess.
function paged(t) {
  let setCat, setPage, cat;
  const [userCat] = t.createSignal("News");
  t.createRoot(() => {
    const [c, s] = t.createOptimistic(() => userCat(), "category"); setCat = s; cat = c;
    const [page, sp] = t.createSignal(3, "page"); setPage = sp;
    const articles = t.createMemo(() => t.ask(`${c()}/${page()}`), "articles");
    t.show(() => `${c()} p${page()} [${articles()}]`);
  });
  let endSave;
  const choose = t.action(function* (next) {
    setCat(next); setPage(0);
    yield new Promise(r => (endSave = r));
  });
  return { choose, endSave: async () => { endSave(); await tick(); t.flush(); await tick(); } };
}

test("turns: the guess shows first, the action's run starts then (original timings)", async () => {
  const t = setup();
  const p = paged(t);
  await t.answer();
  p.choose("Finance"); await tick();
  assert.deepEqual(t.open(), ["Finance/3"], "one waiting run: the guess's");
  await t.answer("Finance/3");
  assert.equal(t.screen(), "Finance p3 [Finance/3]");
  assert.deepEqual(t.open(), ["Finance/0"], "the action's run took its turn");
  await t.answer("Finance/0");
  assert.equal(t.screen(), "Finance p3 [Finance/3]", "held until the action ends");
  await p.endSave();
  assert.equal(t.screen(), "Finance p3 [Finance/3]", "the revert and page 0 need News/0");
  await t.answer("News/0");
  assert.equal(t.screen(), "News p0 [News/0]");
});

test("turns: the guess's request never answers; the action's end replaces the question", async () => {
  const t = setup();
  const p = paged(t);
  await t.answer();
  p.choose("Finance"); await tick();
  assert.deepEqual(t.open(), ["Finance/3"]);
  await p.endSave();
  // the guess reverts here (no authority agrees), so the intended state is News page 0
  assert.ok(t.open().includes("News/0"), "asked at the action's end: " + t.open());
  await t.answer("News/0");
  assert.equal(t.screen(), "News p0 [News/0]");
});
