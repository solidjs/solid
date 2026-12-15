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

for (const held of [false, true])
for (const form of ["direct", "memo", "mount"])
  test(`equal async answer clears pending (${form}${held ? ", held" : ""})`, async E => {
    const q = server("f");
    const [s, setS] = E.createSignal(0, "s");
    const A = E.createMemo(() => q("a" + s()), "A");
    await q.answer("a0", 10);
    const pm = E.createMemo(() => E.isPending(A), "pm");
    const log = [];
    const watch = () => E.createRenderEffect(() => `${form === "memo" ? pm() : E.isPending(A)} ${A()}`, v => log.push(v), "screen");
    if (form !== "mount") watch();
    const t = E.action();
    if (held) t.run(() => setS(1));
    else setS(1);
    E.flush();
    if (form === "mount") watch();
    await q.answer("a1", 10);
    E.flush();
    if (held) eq("held: the shown value is already the answer: not pending", log.at(-1), "false 10");
    t.end();
    await tick();
    E.flush();
    eq("pending clears with an equal answer", log.at(-1), "false 10");
    if (form !== "mount") eq("screens", log, ["false 10", "true 10", "false 10"]);
  });

for (const order of ["two first", "one first"])
test(`second badge mounted while the first badge's landing request is out (${order})`, async E => {
  const q = server("f");
  const [s, setS] = E.createSignal(0, "s");
  const b1 = E.createMemo(() => q("one:" + E.isPending(s)), "b1");
  await q.answer("one:false", "B1f");
  const log = [];
  E.createRenderEffect(() => `${s()} ${E.isPending(s)} ${b1()}`, v => log.push(v), "screen1");
  const t = E.action();
  t.run(() => setS(1));
  E.flush();
  await q.answerOne("one:true", "B1t");
  E.flush();
  eq("first badge revealed", log.at(-1), "0 true B1t");
  t.end();
  await tick();
  E.flush();
  const log2 = [];
  const b2 = E.createMemo(() => q("two:" + E.isPending(s)), "b2");
  E.createRenderEffect(() => `${s()} ${E.isPending(s)} ${b2()}`, v => log2.push(v), "screen2");
  E.flush();
  for (let i = 0; i < 4 && q.outstanding().length; i++) {
    for (const k of order === "two first" ? q.outstanding().sort().reverse() : q.outstanding().sort()) await q.answerOne(k, k.replace(/^(one|two):(true|false)$/, (_, a, b) => (a === "one" ? "B1" : "B2") + b[0]));
    E.flush();
  }
  console.log("       log2", JSON.stringify(log2), "asks", JSON.stringify(q.asks));
  eq("second badge asked its screen question", q.asks.includes("two:true") || log2.includes("0 true B2t"), true);
  eq("first screen lands untorn", log.at(-1), "1 false B1f");
  eq("second badge never torn", log2.filter(x => !/^0 true B2t$|^1 false B2f$/.test(x)), []);
  eq("second badge lands", log2.at(-1), "1 false B2f");
});

// D-25: a verdict read joins nothing. One hold on s; an ordinary write to u.
test("sticky pending does not hold an unrelated write", async E => {
  const q = server("f");
  const [s, setS] = E.createSignal(0, "s");
  const [u, setU] = E.createSignal(0, "u");
  const A = E.createMemo(() => q("a" + s()), "A");
  await q.answer("a0", 0);
  const r = E.createMemo(() => `${E.isPending(A)} ${u()}`, "r");
  const log = [], only = [];
  E.createRenderEffect(r, v => log.push(v), "r-screen");
  E.createRenderEffect(() => `${u()}`, v => only.push(v), "u-screen");
  const t = E.action();
  t.run(() => setS(1));
  E.flush();
  setU(1);
  E.flush();
  eq("an effect reading only u updates", only, ["0", "1"]);
  eq("r shows pending beside the new u", log.at(-1), "true 1");
  t.end();
  await q.answer("a1", 1);
  E.flush();
  eq("landing", log.at(-1), "false 1");
});

test("verdict revealed after the hold is otherwise ready", async E => {
  const q = server("f");
  const [s, setS] = E.createSignal(0, "s");
  const A = E.createMemo(() => q("a" + s()), "A");
  await q.answer("a0", "A0");
  const b = E.createMemo(() => q("b:" + E.isPending(s)), "b");
  await q.answer("b:false", "Bf");
  const log = [];
  E.createRenderEffect(() => `${s()} ${E.isPending(s)} ${A()} ${b()}`, v => log.push(v), "screen");
  const t = E.action();
  t.run(() => setS(1));
  E.flush();
  t.end();
  await q.answerOne("a1", "A1");
  E.flush();
  eq("nothing shows before the badge", log, ["0 false A0 Bf"]);
  await q.answerOne("b:true", "Bt");
  E.flush();
  for (let i = 0; i < 3 && q.outstanding().length; i++) {
    for (const k of q.outstanding()) await q.answerOne(k, k === "b:false" ? "Bf2" : "?");
    E.flush();
  }
  // the landing can supersede the reveal: false is what b's committed computation read
  eq("never torn", log.filter(x => !["0 false A0 Bf", "0 true A0 Bt", "1 false A1 Bf", "1 false A1 Bf2"].includes(x)), []);
  eq("lands with b for false", ["1 false A1 Bf", "1 false A1 Bf2"].includes(log.at(-1)), true);
});

// The same two cases while the hold is LANDING (its badge(false) request out).
async function landingWindow(E) {
  const q = server("f");
  const [s, setS] = E.createSignal(0, "s");
  const [u, setU] = E.createSignal(0, "u");
  const b = E.createMemo(() => q("b:" + E.isPending(s)), "b");
  await q.answer("b:false", "Bf");
  const log = [];
  E.createRenderEffect(() => `${E.isPending(s)} ${b()}`, v => log.push(v), "badge-screen");
  const t = E.action();
  t.run(() => setS(1));
  E.flush();
  await q.answerOne("b:true", "Bt");
  E.flush();
  t.end();
  await tick();
  E.flush();
  return { q, s, u, setU, log };
}
test("during landing: an unrelated write is not held", async E => {
  const w = await landingWindow(E);
  eq("landing waits on badge(false)", w.q.outstanding(), ["b:false"]);
  const r = E.createMemo(() => `${E.isPending(w.s)} ${w.u()}`, "r");
  const log = [], only = [];
  E.createRenderEffect(r, v => log.push(v), "r-screen");
  E.createRenderEffect(() => `${w.u()}`, v => only.push(v), "u-screen");
  w.setU(1);
  E.flush();
  eq("u updates at once", only, ["0", "1"]);
  eq("r: pending beside the new u", log.at(-1), "true 1");
  await w.q.answerOne("b:false", "Bf2");
  E.flush();
  eq("landing", [log.at(-1), w.log.at(-1)], ["false 1", "false Bf2"]);
});
test("during landing: a mounted verdict memo shows what the direct read shows", async E => {
  const w = await landingWindow(E);
  const pm = E.createMemo(() => E.isPending(w.s), "pm");
  const d = [], m = [];
  E.createRenderEffect(() => `${E.isPending(w.s)}`, v => d.push(v), "direct");
  E.createRenderEffect(() => `${pm()}`, v => m.push(v), "memo");
  eq("same", [d.at(-1), m.at(-1)], ["true", "true"]);
  await w.q.answerOne("b:false", "Bf2");
  E.flush();
  eq("both land", [d.at(-1), m.at(-1)], ["false", "false"]);
});

test("during landing: memo chain over the verdict and u", async E => {
  const w = await landingWindow(E);
  const pm = E.createMemo(() => E.isPending(w.s), "pm");
  const r = E.createMemo(() => `${pm()} ${w.u()}`, "r");
  const rr = E.createMemo(() => `[${r()}]`, "rr");
  const log = [], only = [];
  E.createRenderEffect(rr, v => log.push(v), "rr-screen");
  E.createRenderEffect(() => `${w.u()}`, v => only.push(v), "u-screen");
  eq("mounted", log, ["[true 0]"]);
  w.setU(1);
  E.flush();
  eq("u updates at once", only, ["0", "1"]);
  eq("chain shows pending beside the new u", log.at(-1), "[true 1]");
  await w.q.answerOne("b:false", "Bf2");
  E.flush();
  eq("landing", [log.at(-1), w.log.at(-1)], ["[false 1]", "false Bf2"]);
  w.setU(2);
  E.flush();
  eq("after", log.at(-1), "[false 2]");
});

const only = process.argv[2];
for (const [name, fn] of Object.entries(T)) {
  if (only && !name.includes(only)) continue;
  console.log(name);
  const E = await fresh(process.env.ENGINE || "./engine.js");
  try { await fn(E); } catch (e) { eq("threw", String(e.stack).split("\n").slice(0, 3).join(" / "), null); }
}
summary();
