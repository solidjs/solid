// Source-side observation invalidation (reviewer via Ryan 12:51Z): a reader of an
// observation re-runs only when that observation changed; direct and memo forms ask
// the same requests; duplicate flights answered separately with distinct values.
import { known, fresh, tick, server, eq, summary } from "./harness.js";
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
// The graph under test is built by `build(w)` either BEFORE the action (an existing
// graph, on screen when the hold opens) or DURING the landing window (a new mount).
// Both must give the same screens.
async function landingWindow(E, when, build) {
  const q = server("f");
  const [s, setS] = E.createSignal(0, "s");
  const [u, setU] = E.createSignal(0, "u");
  const w = { q, s, u, setU, log: [], E };
  const b = E.createMemo(() => q("b:" + E.isPending(s)), "b");
  await q.answer("b:false", "Bf");
  E.createRenderEffect(() => `${E.isPending(s)} ${b()}`, v => w.log.push(v), "badge-screen");
  if (when === "before") Object.assign(w, await build(w));
  const t = E.action();
  t.run(() => setS(1));
  E.flush();
  await q.answerOne("b:true", "Bt");
  E.flush();
  t.end();
  await tick();
  E.flush();
  if (when === "during") Object.assign(w, await build(w));
  return w;
}
for (const when of ["before", "during"]) {
  test(`landing window (graph built ${when}): an unrelated write is not held`, async E => {
    const w = await landingWindow(E, when, w => {
      const r = E.createMemo(() => `${E.isPending(w.s)} ${w.u()}`, "r");
      const rl = [], only = [];
      E.createRenderEffect(r, v => rl.push(v), "r-screen");
      E.createRenderEffect(() => `${w.u()}`, v => only.push(v), "u-screen");
      return { rl, only };
    });
    eq("landing waits on badge(false)", w.q.outstanding(), ["b:false"]);
    eq("r before the write", w.rl.at(-1), "true 0");
    w.setU(1);
    E.flush();
    eq("u updates at once", w.only.at(-1), "1");
    eq("r: pending beside the new u", w.rl.at(-1), "true 1");
    await w.q.answerOne("b:false", "Bf2");
    E.flush();
    eq("landing", [w.rl.at(-1), w.log.at(-1)], ["false 1", "false Bf2"]);
  });
  test(`landing window (graph built ${when}): a verdict memo shows what the direct read shows`, async E => {
    const w = await landingWindow(E, when, w => {
      const pm = E.createMemo(() => E.isPending(w.s), "pm");
      const d = [], m = [];
      E.createRenderEffect(() => `${E.isPending(w.s)}`, v => d.push(v), "direct");
      E.createRenderEffect(() => `${pm()}`, v => m.push(v), "memo");
      return { d, m };
    });
    eq("same", [w.d.at(-1), w.m.at(-1)], ["true", "true"]);
    await w.q.answerOne("b:false", "Bf2");
    E.flush();
    eq("both land", [w.d.at(-1), w.m.at(-1)], ["false", "false"]);
  });
  test(`landing window (graph built ${when}): memo chain over the verdict and u`, async E => {
    const w = await landingWindow(E, when, w => {
      const pm = E.createMemo(() => E.isPending(w.s), "pm");
      const r = E.createMemo(() => `${pm()} ${w.u()}`, "r");
      const rr = E.createMemo(() => `[${r()}]`, "rr");
      const cl = [], only = [];
      E.createRenderEffect(rr, v => cl.push(v), "rr-screen");
      E.createRenderEffect(() => `${w.u()}`, v => only.push(v), "u-screen");
      return { cl, only };
    });
    eq("before the write", w.cl.at(-1), "[true 0]");
    w.setU(1);
    E.flush();
    eq("u updates at once", w.only.at(-1), "1");
    eq("chain shows pending beside the new u", w.cl.at(-1), "[true 1]");
    await w.q.answerOne("b:false", "Bf2");
    E.flush();
    eq("landing", [w.cl.at(-1), w.log.at(-1)], ["[false 1]", "false Bf2"]);
    w.setU(2);
    E.flush();
    eq("after", w.cl.at(-1), "[false 2]");
  });
  test(`landing window (graph built ${when}): a second badge asks the landing's question once`, async E => {
    const w = await landingWindow(E, when, async w => {
      const b2 = E.createMemo(() => w.q("two:" + E.isPending(w.s)), "b2");
      const l2 = [];
      E.createRenderEffect(() => `${E.isPending(w.s)} ${b2()}`, v => l2.push(v), "b2-screen");
      if (when === "before") await w.q.answer("two:false", "F0"), E.flush();
      return { l2 };
    });
    // b2 is on screen before the action: its pending question two:true must answer
    // before pending shows (S-51); by then the action's hold is ready, so the landing
    // overtakes the reveal. Built during the landing it reads the screen's pending.
    const asks0 = w.q.asks.length;
    for (const k of w.q.outstanding()) if (k.startsWith("two:")) await w.q.answerOne(k, k === "two:true" ? "T" : "F"), E.flush();
    await w.q.answerOne("b:false", "Bf2").catch(() => {});
    E.flush();
    for (const k of w.q.outstanding()) if (k.startsWith("two:")) await w.q.answerOne(k, k === "two:true" ? "T" : "F2"), E.flush();
    eq("nothing outstanding", w.q.outstanding(), []);
    eq("screen never pairs a verdict with the other answer", w.l2.filter(v => (v[0] === "t") !== /T/.test(v)), []);
    eq("lands settled", [w.l2.at(-1).split(" ")[0], w.log.at(-1).split(" ")[0]], ["false", "false"]);
    if (when === "before")
      eq("the landing does not re-ask questions whose answers are committed (two:false F0, b:false Bf)", w.q.asks.slice(asks0), []);
    else eq("the landing asks its own question once", w.q.asks.slice(asks0).filter(k => k.startsWith("two:")), ["two:false"]);
  });
  test(`landing window (graph built ${when}): direct memo over the verdict and u`, async E => {
    const w = await landingWindow(E, when, w => {
      const pm = E.createMemo(() => E.isPending(w.s), "pm");
      const r = E.createMemo(() => `${pm()} ${w.u()}`, "r");
      const cl = [];
      E.createRenderEffect(r, v => cl.push(v), "r-screen");
      E.createRenderEffect(() => `${E.isPending(w.s)} ${w.u()}`, v => (w.dl ||= []).push(v), "direct");
      return { cl };
    });
    w.setU(1);
    E.flush();
    eq("memo and direct agree", [w.cl.at(-1), w.dl.at(-1)], ["true 1", "true 1"]);
    await w.q.answerOne("b:false", "Bf2");
    E.flush();
    eq("landing", [w.cl.at(-1), w.dl.at(-1)], ["false 1", "false 1"]);
  });
}

// Two independent holds share one verdict reader; both become ready in one tick.
// Each landing turns its own verdict back; the reader must re-derive for each and
// neither landing may wait on the other (reviewer 18:42Z: stack overflow on v18).
for (const order of ["x first", "y first"])
  for (const form of ["memo", "async"]) {
    test(`two holds share a verdict reader, both end in one tick (${form}, ${order})`, async E => {
      const q = server("f");
      const [x, setX] = E.createSignal(0, "x");
      const [y, setY] = E.createSignal(0, "y");
      const r =
        form === "memo"
          ? E.createMemo(() => `${E.isPending(x)} ${E.isPending(y)}`, "r")
          : E.createMemo(() => q(`r:${E.isPending(x)} ${E.isPending(y)}`), "r");
      if (form === "async") await q.answer("r:false false", "R00");
      const log = [];
      E.createRenderEffect(() => `${E.isPending(x)} ${E.isPending(y)} ${x()} ${y()} | ${r()}`, v => log.push(v), "screen");
      const A = E.action(), B = E.action();
      A.run(() => setX(1));
      B.run(() => setY(1));
      E.flush();
      if (form === "async") for (const k of q.outstanding()) await q.answerOne(k, "R:" + k), E.flush();
      const [a, b] = order === "x first" ? [A, B] : [B, A];
      a.end();
      b.end();
      await tick();
      E.flush();
      for (let i = 0; i < 4 && q.outstanding().length; i++) for (const k of q.outstanding()) await q.answerOne(k, "R:" + k), E.flush();
      eq("nothing outstanding", q.outstanding(), []);
      if (form === "async") eq("each landing asks its question once", q.asks.slice(2).sort(), ["r:false false", "r:false true"]);
      const last = log.at(-1);
      eq("both landed", last.split(" | ")[0], "false false 1 1");
      if (form === "memo") eq("reader settled", last.split(" | ")[1], "false false");
      else eq("reader settled", last.split(" | ")[1], "R:r:false false");
      eq("never torn", log.filter(v => form === "memo" && v.split(" | ")[0].split(" ").slice(0, 2).join(" ") !== v.split(" | ")[1]), []);
    });
  }

for (const form of ["memo", "async"])
  test(`three holds share a verdict reader, all end in one tick (${form})`, async E => {
    const q = server("f");
    const sig = ["x", "y", "z"].map(k => E.createSignal(0, k));
    const key = () => sig.map(([g]) => (E.isPending(g) ? "t" : "f")).join("");
    const r = form === "memo" ? E.createMemo(key, "r") : E.createMemo(() => q("r:" + key()), "r");
    if (form === "async") await q.answer("r:fff", "R:r:fff");
    const log = [];
    E.createRenderEffect(() => `${sig.map(([g]) => g()).join("")} ${r()}`, v => log.push(v), "screen");
    const acts = sig.map(([, set]) => {
      const a = E.action();
      a.run(() => set(1));
      return a;
    });
    E.flush();
    for (const k of q.outstanding()) await q.answerOne(k, "R:" + k), E.flush();
    for (const a of [acts[2], acts[0], acts[1]]) a.end();
    await tick();
    E.flush();
    for (let i = 0; i < 6 && q.outstanding().length; i++) for (const k of q.outstanding()) await q.answerOne(k, "R:" + k), E.flush();
    eq("nothing outstanding", q.outstanding(), []);
    eq("all landed, reader settled", log.at(-1), form === "memo" ? "111 fff" : "111 R:r:fff");
    if (form === "async") eq("each landing asks once", q.asks, ["r:fff", "r:ttt", "r:ftt", "r:fft", "r:fff"]);
  });

// The same two holds with the verdicts extracted into memos: the propagations of
// both landings converge downstream of the verdict readers (reviewer 20:23Z).
for (const order of ["x first", "y first"])
  for (const form of ["memo", "async"])
    test(`two holds converge below extracted verdict memos, both end in one tick (${form}, ${order})`, async E => {
      const q = server("f");
      const [x, setX] = E.createSignal(0, "x");
      const [y, setY] = E.createSignal(0, "y");
      const px = E.createMemo(() => E.isPending(x), "px");
      const py = E.createMemo(() => E.isPending(y), "py");
      const pair =
        form === "memo" ? E.createMemo(() => `${px()} ${py()}`, "pair") : E.createMemo(() => q(`r:${px()} ${py()}`), "pair");
      if (form === "async") await q.answer("r:false false", "R:r:false false");
      const log = [];
      E.createRenderEffect(() => `${E.isPending(x)} ${E.isPending(y)} | ${pair()}`, v => log.push(v), "screen");
      const A = E.action(), B = E.action();
      A.run(() => setX(1));
      B.run(() => setY(1));
      E.flush();
      for (const k of q.outstanding()) await q.answerOne(k, "R:" + k), E.flush();
      const [a, b] = order === "x first" ? [A, B] : [B, A];
      a.end();
      b.end();
      await tick();
      E.flush();
      for (let i = 0; i < 4 && q.outstanding().length; i++) for (const k of q.outstanding()) await q.answerOne(k, "R:" + k), E.flush();
      E.flush();
      eq("nothing outstanding", q.outstanding(), []);
      eq("settled", log.at(-1), form === "memo" ? "false false | false false" : "false false | R:r:false false");
      if (form === "memo") eq("never torn", log.filter(v => v.split(" | ")[0] !== v.split(" | ")[1]), []);
    });

// Deeper convergence: three holds, extracted verdict memos, a chain below the
// meeting point, and an async question at the bottom.
for (const form of ["memo", "async"])
  test(`three holds converge two levels below extracted verdict memos (${form})`, async E => {
    const q = server("f");
    const sig = ["x", "y", "z"].map(k => E.createSignal(0, k));
    const ps = sig.map(([g], i) => E.createMemo(() => (E.isPending(g) ? "t" : "f"), "p" + i));
    const pair = E.createMemo(() => ps[0]() + ps[1](), "pair");
    const all = E.createMemo(() => pair() + ps[2](), "all");
    const top = form === "memo" ? all : E.createMemo(() => q("r:" + all()), "top");
    if (form === "async") await q.answer("r:fff", "R:r:fff");
    const log = [];
    E.createRenderEffect(() => `${sig.map(([g]) => (E.isPending(g) ? "t" : "f")).join("")} ${top()}`, v => log.push(v), "screen");
    const acts = sig.map(([, set]) => {
      const a = E.action();
      a.run(() => set(1));
      return a;
    });
    E.flush();
    for (const k of q.outstanding()) await q.answerOne(k, "R:" + k), E.flush();
    for (const a of [acts[1], acts[2], acts[0]]) a.end();
    await tick();
    E.flush();
    for (let i = 0; i < 6 && q.outstanding().length; i++) for (const k of q.outstanding()) await q.answerOne(k, "R:" + k), E.flush();
    eq("nothing outstanding", q.outstanding(), []);
    eq("settled", log.at(-1), form === "memo" ? "fff fff" : "fff R:r:fff");
    if (form === "memo") eq("never torn", log.filter(v => v.split(" ")[0] !== v.split(" ")[1]), []);
    else eq("one question per landing", q.asks.length, 5);
  });

// Serializing landings must not make a hold wait on an unrelated landing's question.
test("a landing waiting on its question does not hold back a disjoint landing", async E => {
  const q = server("f");
  const [x, setX] = E.createSignal(0, "x");
  const [y, setY] = E.createSignal(0, "y");
  const rx = E.createMemo(() => q("x:" + E.isPending(x)), "rx");
  const py = E.createMemo(() => E.isPending(y), "py");
  await q.answer("x:false", "X0");
  const lx = [], ly = [];
  E.createRenderEffect(() => `${E.isPending(x)} ${rx()}`, v => lx.push(v), "x-screen");
  E.createRenderEffect(() => `${E.isPending(y)} ${py()} ${y()}`, v => ly.push(v), "y-screen");
  const A = E.action(), B = E.action();
  A.run(() => setX(1));
  B.run(() => setY(1));
  E.flush();
  for (const k of q.outstanding()) await q.answerOne(k, "R:" + k), E.flush();
  A.end();
  B.end();
  await tick();
  E.flush();
  eq("x's landing waits on its question", q.outstanding(), ["x:false"]);
  eq("y lands without it", ly.at(-1), "false false 1");
  await q.answerOne("x:false", "X1");
  E.flush();
  eq("x lands", lx.at(-1), "false X1");
});

const only = process.argv[2];
for (const [name, fn] of Object.entries(T)) {
  if (only && !name.includes(only)) continue;
  console.log(name);
  const E = await fresh(process.env.ENGINE || "./engine.js");
  try { await fn(E); } catch (e) { eq("threw", String(e.stack).split("\n").slice(0, 3).join(" / "), null); }
}
summary();
