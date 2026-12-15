// Source-side observation invalidation (reviewer via Ryan 12:51Z): a reader of an
// observation re-runs only when that observation changed; direct and memo forms ask
// the same requests; duplicate flights answered separately with distinct values.
import { fresh, tick, server, eq, summary } from "./harness.js";
const T = {};
const test = (n, f) => (T[n] = f);

for (const form of ["direct", "memo"])
  test(`badge ${form}: fetch(isPending(s)) over held writes 0->1->2->3`, async E => {
    const q = server("f");
    const [s, setS] = E.createSignal(0, "s");
    const pm = form === "memo" ? E.createMemo(() => E.isPending(s), "pm") : null;
    const badge = E.createMemo(() => q(String(pm ? pm() : E.isPending(s))), "badge");
    await q.answer("false", "B0");
    const log = [];
    E.createRenderEffect(() => `${E.isPending(s)} ${badge()}`, v => log.push(v), "screen");
    const t = E.action();
    for (const v of [1, 2, 3]) {
      t.run(() => setS(v));
      E.flush();
    }
    eq("requests while held", q.take(), ["false", "true"]);
    eq("outstanding", q.outstanding(), ["true"]);
    await q.answerOne("true", "B1");
    E.flush();
    eq("the original request reveals", log.at(-1), "true B1");
    t.end();
    await tick();
    E.flush();
    const land = q.take();
    for (const k of q.outstanding()) await q.answerOne(k, "B0'");
    E.flush();
    eq("landing asks", land, ["false"]);
    eq("screen", log, ["false B0", "true B1", "false B0'"]);
  });

for (const form of ["direct", "memo"])
  test(`latest ${form}: fetch(latest(M)) while M re-asks under a hold`, async E => {
    const q = server("f");
    const [s, setS] = E.createSignal(0, "s");
    const M = E.createMemo(() => (s(), q("m")), "M");
    await q.answer("m", 1);
    const lm = form === "memo" ? E.createMemo(() => E.latest(M), "lm") : null;
    const R = E.createMemo(() => q("r" + (lm ? lm() : E.latest(M))), "R");
    await q.answer("r1", "R1");
    const log = [];
    E.createRenderEffect(() => `${E.latest(M)} ${R()}`, v => log.push(v), "screen");
    q.take();
    const t = E.action();
    for (const v of [1, 2]) {
      t.run(() => setS(v));
      E.flush();
    }
    eq("M re-asks, R does not (latest(M) unchanged)", q.take(), ["m", "m"]);
    await q.answerOne("m", 1);
    await q.answerOne("m", 2);
    E.flush();
    eq("R asks once for the new latest", q.take(), ["r2"]);
    await q.answerOne("r2", "R2");
    E.flush();
    eq("screen", log.at(-1), "2 R2");
    t.end();
    await tick();
    E.flush();
    eq("landing asks nothing", q.take(), []);
    eq("no outstanding", q.outstanding(), []);
  });

test("checkout: guess 2, 3, 2 in one flush; each flight answered on its own", async E => {
  const api = server("api");
  const [rev] = E.createSignal(0, "rev");
  const qty = E.createMemo(() => (rev(), api("qty")), "qty");
  await api.answer("qty", 1);
  const total = E.createMemo(() => api(`t:${qty()}`), "total");
  await api.answer("t:1", 10);
  api.take();
  const log = [];
  E.createRenderEffect(() => `${E.latest(total)}`, v => log.push(v));
  const act = E.action();
  act.run(() => E.setOptimistic(qty, 2));
  E.flush();
  act.run(() => E.refresh(qty));
  E.flush();
  act.run(() => E.setOptimistic(qty, 3));
  act.run(() => E.setOptimistic(qty, 2));
  await api.answerOne("qty", 2);
  E.flush();
  const asks = api.take();
  eq("one t:2 in flight", api.outstanding().filter(k => k === "t:2").length, 1);
  eq("requests", asks.filter(k => k !== "qty"), ["t:2"]);
  while (api.outstanding().includes("t:2")) await api.answerOne("t:2", log.length > 5 ? 99 : 20 + api.outstanding().length - 1);
  E.flush();
  eq("screen after the answer", log.at(-1), "20");
  act.end();
  await tick();
  E.flush();
  eq("commit agrees with the screen", log.at(-1), "20");
  eq("nothing asked at the landing", api.outstanding(), []);
});

const only = process.argv[2];
for (const [name, fn] of Object.entries(T)) {
  if (only && !name.includes(only)) continue;
  console.log(name);
  const E = await fresh(process.env.ENGINE || "./engine.js");
  try { await fn(E); } catch (e) { eq("threw", String(e.stack).split("\n").slice(0, 3).join(" / "), null); }
}
summary();
