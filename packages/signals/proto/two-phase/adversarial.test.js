// Adversarial cases from the reviewer (12-15 10:43Z).
import { fresh, tick, server, eq, summary } from "./harness.js";
const T = {};
const test = (n, f) => (T[n] = f);

// ---- three relationships: committed (a), display lane (b), proposal (c) -------------
function three(E) {
  const q = server("r");
  const [s, setS] = E.createSignal(false, "s");
  const [a, setA] = E.createSignal("a0", "a");
  const [b, setB] = E.createSignal("b0", "b");
  const [c, setC] = E.createSignal("c0", "c");
  const result = E.createMemo(() => {
    const next = E.latest(s);
    return q(s() ? E.latest(c) : next ? E.latest(b) : E.latest(a));
  }, "result");
  return { q, s, setS, a, setA, b, setB, c, setC, result };
}
async function threeStart(E) {
  const w = three(E);
  await w.q.answer("a0");
  w.q.take();
  w.log = [];
  E.createRenderEffect(w.result, v => w.log.push(v));
  w.t = E.action();
  w.t.run(() => w.setS(true));
  E.flush();
  eq("hold s: frame asks c0, lane asks b0", w.q.take().sort(), ["b0", "c0"]);
  return w;
}
for (const src of ["a", "b", "c"])
  test(`three: plain write to ${src} before either answer`, async E => {
    const w = await threeStart(E);
    w["set" + src.toUpperCase()](src + "1");
    E.flush();
    eq(`asks`, w.q.take(), { a: [], b: ["b1"], c: ["c1"] }[src]);
    eq("screen keeps the committed answer", w.log, ["r(a0)"]);
    // stale answers never show; current ones do
    await w.q.answer("b0").catch(() => {});
    await w.q.answer(src === "b" ? "b1" : "b0").catch(() => {});
    eq("lane shows", w.log.at(-1), src === "b" ? "r(b1)" : "r(b0)");
    w.t.end();
    await tick();
    await w.q.answer("c0").catch(() => {});
    await w.q.answer(src === "c" ? "c1" : "c0").catch(() => {});
    eq("lands", w.log.at(-1), src === "c" ? "r(c1)" : "r(c0)");
    eq("no request at landing", w.q.take(), []);
  });
for (const src of ["a", "b", "c"])
  test(`three: held write to ${src} (other action) before either answer`, async E => {
    const w = await threeStart(E);
    const u = E.action();
    u.run(() => w["set" + src.toUpperCase()](src + "1"));
    E.flush();
    // latest() reads every source here, so a held write is seen ahead in both views
    eq(`asks`, w.q.take(), { a: [], b: ["b1"], c: ["c1"] }[src]);
    u.end();
    await tick();
    E.flush();
    eq("no request when that action lands", w.q.take(), []);
  });
test("three: a changes, then the hold nets back: the committed question is stale", async E => {
  const w = await threeStart(E);
  w.setA("a1");
  E.flush();
  eq("a alone asks nothing", w.q.take(), []);
  w.t.run(() => w.setS(false));
  E.flush();
  eq("netting: display falls back to the committed frame, which read a", w.q.take(), ["a1"]);
  await w.q.answer("b0").catch(() => {});
  await w.q.answer("c0").catch(() => {});
  eq("void answers never show", w.log, ["r(a0)"]);
  await w.q.answer("a1");
  w.t.end();
  await tick();
  eq("shows a1", w.log, ["r(a0)", "r(a1)"]);
});
test("three: hold nets back with nothing changed: no request", async E => {
  const w = await threeStart(E);
  w.t.run(() => w.setS(false));
  E.flush();
  eq("asks", w.q.take(), []);
  await w.q.answer("b0").catch(() => {});
  await w.q.answer("c0").catch(() => {});
  eq("void answers never show", w.log, ["r(a0)"]);
});

// ---- adoption: the display flight must be the current one ---------------------------
function checkout(E) {
  const api = server("api");
  const [rev] = E.createSignal(0, "rev");
  const qty = E.createMemo(() => (rev(), api("qty")), "qty");
  return { api, qty };
}
async function checkoutStart(E) {
  const w = checkout(E);
  await w.api.answer("qty", 1);
  w.total = E.createMemo(() => w.api(`t:${w.qty()}`), "total");
  await w.api.answer("t:1", 10);
  w.api.take();
  w.log = [];
  E.createRenderEffect(() => `${E.latest(w.total)}`, v => w.log.push(v));
  w.act = E.action();
  return w;
}
test("adopt: second guess supersedes the display flight; truth equals the second", async E => {
  const w = await checkoutStart(E);
  w.act.run(() => E.setOptimistic(w.qty, 2));
  E.flush();
  w.act.run(() => E.setOptimistic(w.qty, 3));
  E.flush();
  eq("display asks t:2 then t:3", w.api.take(), ["t:2", "t:3"]);
  w.act.run(() => E.refresh(w.qty));
  E.flush();
  w.api.take();
  await w.api.answer("qty", 3);
  eq("truth 3: frame adopts the current display flight", w.api.take(), []);
  await w.api.answer("t:2", 20).catch(() => {});
  eq("superseded display answer never shows", w.log, ["10"]);
  await w.api.answer("t:3", 30);
  w.act.end();
  await tick();
  E.flush();
  eq("shows and lands", w.log, ["10", "30"]);
});
test("adopt: truth equals the FIRST guess, not the current one", async E => {
  const w = await checkoutStart(E);
  w.act.run(() => E.setOptimistic(w.qty, 2));
  E.flush();
  w.act.run(() => E.setOptimistic(w.qty, 3));
  E.flush();
  w.act.run(() => E.refresh(w.qty));
  E.flush();
  w.api.take();
  await w.api.answer("qty", 2);
  eq("truth 2 differs from the display's 3: frame asks t:2 itself", w.api.take(), ["t:2"]);
});
test("adopt: display input changed and changed back in one flush", async E => {
  const w = await checkoutStart(E);
  w.act.run(() => E.setOptimistic(w.qty, 2));
  E.flush();
  w.act.run(() => E.refresh(w.qty));
  E.flush();
  w.api.take();
  w.act.run(() => E.setOptimistic(w.qty, 3));
  w.act.run(() => E.setOptimistic(w.qty, 2));
  await w.api.answer("qty", 2); // same flush as the A->B->A display writes
  const asks = w.api.take();
  eq("at most one t:2 request in flight for the display, frame shares it", asks.filter(x => x === "t:2").length <= 1, true);
  await w.api.answer("t:2", 20).catch(() => {});
  w.act.end();
  await tick();
  E.flush();
  for (const k of w.api.take()) await w.api.answer(k, 20).catch(() => {});
  eq("lands on 20", w.log.at(-1), "20");
});
test("adopt: display flight from before an unrelated input changed", async E => {
  const api = server("api");
  const [rev] = E.createSignal(0, "rev");
  const [tax, setTax] = E.createSignal(0, "tax");
  const qty = E.createMemo(() => (rev(), api("qty")), "qty");
  await api.answer("qty", 1);
  const total = E.createMemo(() => api(`t:${qty()}:${tax()}`), "total");
  await api.answer("t:1:0", 10);
  api.take();
  const log = [];
  E.createRenderEffect(() => `${E.latest(total)}`, v => log.push(v));
  const act = E.action();
  act.run(() => E.setOptimistic(qty, 2));
  E.flush();
  act.run(() => E.refresh(qty));
  E.flush();
  eq("asks", api.take(), ["t:2:0", "qty"]);
  setTax(5);
  E.flush();
  // D-10/S-12: total's committed frame read tax, and the action's hold will
  // replace it, so the tax write joins that hold; the screen keeps tax 0.
  eq("tax joins the hold: nothing asks yet", api.take(), []);
  await api.answer("qty", 2);
  eq("frame asks t:2:5; it does not adopt the stale t:2:0 flight", api.take(), ["t:2:5"]);
  await api.answer("t:2:0", 20).catch(() => {});
  await api.answer("t:2:5", 25);
  act.end();
  await tick();
  E.flush();
  eq("lands on t:2:5", log.at(-1), "25");
});

const only = process.argv[2];
for (const [name, fn] of Object.entries(T)) {
  if (only && !name.includes(only)) continue;
  console.log(name);
  const E = await fresh(process.env.ENGINE || "./engine.js");
  try { await fn(E); } catch (e) { eq("threw", String(e.stack).split("\n").slice(0, 3).join(" / "), null); }
}
summary();
