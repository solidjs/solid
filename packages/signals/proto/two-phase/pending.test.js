// isPending as a committed observation (Ryan 12-15 12:22Z): S-51, S-54, new mounts,
// unrelated wakes, and the pair that shows the committed verdict is not derivable.
import { fresh, tick, server, eq, known, summary } from "./harness.js";
const T = {};
const test = (n, f) => (T[n] = f);

// S-51: a pass that asks reads ahead on the screen; the verdict shows with the badge.
function s51(E, extra) {
  const q = server("f");
  const [id, setId] = E.createSignal(0, "id");
  const [u, setU] = E.createSignal(0, "u");
  const details = E.createMemo(() => q("d" + (1 + id())), "details");
  const badge = E.createMemo(() => q("b" + (1 + id() + (E.isPending(id) ? 1 : 0))), "badge");
  const pm = E.createMemo(() => E.isPending(id), "pm"); // a memo between the verdict and the screen
  return { q, id, setId, u, setU, details, badge, pm };
}
const scr = (E, x, withU) => () => `${withU ? x.u() + " " : ""}${x.id()} ${x.details()} ${E.isPending(x.id)} ${x.badge()}`;

test("S-51 rows", async E => {
  const x = s51(E);
  await x.q.answer("d1", 1);
  await x.q.answer("b1", 1);
  E.flush();
  x.q.take();
  const log = [], viaMemo = [];
  E.createRenderEffect(scr(E, x), v => log.push(v), "screen");
  E.createRenderEffect(() => `${x.pm()}`, v => viaMemo.push(v), "viaMemo");
  eq("0 primed", log, ["0 1 false 1"]);
  x.setId(2);
  E.flush();
  eq("1 nothing shows", log, ["0 1 false 1"]);
  eq("1 memo form agrees", viaMemo, ["false"]);
  const asked = x.q.take();
  eq("1 asks badge(0,true) and details(2)", ["b2", "d3"].every(k => asked.includes(k)), true);
  eq("1 asks nothing else (badge(2,false) may go now or at landing)", asked.filter(k => !["b2", "d3", "b3"].includes(k)), []);
  await x.q.answer("d3", 3);
  E.flush();
  eq("2 nothing shows", log, ["0 1 false 1"]);
  await x.q.answer("b2", 2);
  E.flush();
  eq("3 verdict with the badge that read it", log, ["0 1 false 1", "0 1 true 2"]);
  eq("3 memo form agrees", viaMemo, ["false", "true"]);
  const later = x.q.take();
  eq("3 asks only badge(2,false) if not asked yet", later.filter(k => k !== "b3" || asked.includes("b3")), []);
  await x.q.answer("b3", 3);
  E.flush();
  eq("4 the frame", log, ["0 1 false 1", "0 1 true 2", "2 3 false 3"]);
  eq("4 memo form agrees", viaMemo, ["false", "true", "false"]);
  eq("4 no more requests", x.q.take(), []);
});

test("S-51 unrelated wakes and new mounts", async E => {
  const x = s51(E);
  await x.q.answer("d1", 1);
  await x.q.answer("b1", 1);
  E.flush();
  const log = [];
  E.createRenderEffect(scr(E, x, true), v => log.push(v), "screen");
  x.setId(2);
  E.flush();
  x.setU(1);
  E.flush();
  eq("unrelated wake shows the committed verdict", log.at(-1), "1 0 1 false 1");
  const m1 = [];
  E.createRenderEffect(() => `${E.isPending(x.id)}`, v => m1.push(v), "mount1");
  const mm = E.createMemo(() => E.isPending(x.id), "mm1");
  const m1b = [];
  E.createRenderEffect(() => `${mm()}`, v => m1b.push(v), "mount1memo");
  eq("new mount before the reveal agrees", [m1.at(-1), m1b.at(-1)], ["false", "false"]);
  await x.q.answer("b2", 2);
  E.flush();
  eq("reveal", log.at(-1), "1 0 1 true 2");
  eq("mounts follow", [m1.at(-1), m1b.at(-1)], ["true", "true"]);
  x.setU(2);
  E.flush();
  eq("unrelated wake after the reveal", log.at(-1), "2 0 1 true 2");
  const m2 = [];
  E.createRenderEffect(() => `${E.isPending(x.id)}`, v => m2.push(v), "mount2");
  eq("new mount after the reveal agrees", m2, ["true"]);
  await x.q.answer("d3", 3);
  await x.q.answer("b3", 3);
  E.flush();
  eq("landing", log.at(-1), "2 2 3 false 3");
  eq("mounts land with it", [m1.at(-1), m1b.at(-1), m2.at(-1)], ["false", "false", "false"]);
});

// S-54: isPending of a ready answer the frame still holds.
function s54(E) {
  const q = server("f");
  const [a] = E.createSignal(0, "a");
  const [b] = E.createSignal(0, "b");
  const [u, setU] = E.createSignal(0, "u");
  const left = E.createMemo(() => q("l" + (1 + a())), "left");
  const right = E.createMemo(() => q("r" + (1 + b())), "right");
  const total = E.createMemo(() => 1 + left() + right(), "total");
  return { q, a, b, u, setU, left, right, total };
}
test("S-54 rows, unrelated wakes and new mounts", async E => {
  const x = s54(E);
  await x.q.answer("l1", 1);
  await x.q.answer("r1", 1);
  E.flush();
  x.q.take();
  const vals = [], pend = [];
  E.createRenderEffect(() => `${x.left()} ${x.total()}`, v => vals.push(v), "vals");
  E.createRenderEffect(() => `${x.u()} ${E.isPending(x.left)}`, v => pend.push(v), "pend");
  eq("0 primed", [vals.at(-1), pend.at(-1)], ["1 3", "0 false"]);
  const t = E.action();
  t.run(() => {
    E.setOptimistic(x.a, 1);
    E.setOptimistic(x.b, 1);
  });
  E.flush();
  await tick();
  eq("1 asks", x.q.take().sort(), ["l2", "r2"]);
  eq("1 pending shows at once", [vals.at(-1), pend.at(-1)], ["1 3", "0 true"]);
  await x.q.answer("l2", 2);
  E.flush();
  eq("2 left's answer beneath the hold: pending stays", [vals.at(-1), pend.at(-1)], ["1 3", "0 true"]);
  x.setU(1);
  E.flush();
  eq("2 unrelated wake keeps it", pend.at(-1), "1 true");
  const m = [];
  E.createRenderEffect(() => `${E.isPending(x.left)}`, v => m.push(v), "mount");
  eq("2 new mount agrees", m, ["true"]);
  await x.q.answer("r2", 2);
  E.flush();
  eq("3 right lands: the frame shows", [vals.at(-1), pend.at(-1), m.at(-1)], ["2 5", "1 false", "false"]);
  t.end();
  await tick();
  E.flush();
  eq("4 the action lands: guesses revert and re-fetch", x.q.take().sort(), ["l1", "r1"]);
  eq("4 screen", [vals.at(-1), pend.at(-1), m.at(-1)], ["2 5", "1 true", "true"]);
  await x.q.answer("l1", 1);
  await x.q.answer("r1", 1);
  E.flush();
  eq("after", [vals.at(-1), pend.at(-1), m.at(-1)], ["1 3", "1 false", "false"]);
  eq("pending screen never flickered", pend, ["0 false", "0 true", "1 true", "1 false", "1 true", "1 false"]);
});


test("S-54 extended: latest(left) advances while pending stays (D-23)", async E => {
  const x = s54(E);
  await x.q.answer("l1", 1);
  await x.q.answer("r1", 1);
  E.flush();
  x.q.take();
  const log = [];
  E.createRenderEffect(() => `${x.left()} ${E.latest(x.left)} ${E.isPending(x.left)}`, v => log.push(v), "row");
  // total is shown: it ties left's value to right (an unshown total holds nothing, F-3)
  E.createRenderEffect(x.total, () => {}, "total");
  const t = E.action();
  t.run(() => {
    E.setOptimistic(x.a, 1);
    E.setOptimistic(x.b, 1);
  });
  E.flush();
  await tick();
  eq("1", log.at(-1), "1 1 true");
  await x.q.answer("l2", 2);
  E.flush();
  eq("2 latest advances, value and pending wait for right", log.at(-1), "1 2 true");
  const m = [];
  E.createRenderEffect(() => `${E.latest(x.left)} ${E.isPending(x.left)}`, v => m.push(v), "mount");
  eq("2 new mount agrees", m, ["2 true"]);
  await x.q.answer("r2", 2);
  E.flush();
  eq("3", log.at(-1), "2 2 false");
  eq("requests", x.q.take().sort(), ["l2", "r2"]);
  eq("no flicker", log, ["1 1 false", "1 1 true", "1 2 true", "2 2 false"]);
});

// Two histories reach the same hold/lane state of M; only the verdict last revealed differs.
async function pair(E, revealFirst) {
  const q = server("f");
  const [s, setS] = E.createSignal(0, "s");
  const M = E.createMemo(() => q("m" + s()), "M");
  await q.answer("m0", "M0");
  const B = E.createMemo(() => q("b" + E.isPending(M)), "B");
  await q.answer("bfalse", "B0");
  E.flush();
  const log = [];
  E.createRenderEffect(() => `${E.isPending(M)} ${B()}`, v => log.push(v), "screen");
  q.take();
  const t = E.action();
  t.run(() => setS(1));
  E.flush();
  const asks = q.take();
  if (revealFirst) {
    if (process.env.DBGY) console.log("       out", JSON.stringify(q.outstanding()));
    await q.answer("btrue", "B1");
    E.flush();
    t.run(() => setS(0));
    E.flush();
    t.run(() => setS(1));
    E.flush();
  }
  const n = M.node;
  const state = {
    v: n.v, pv: String(n.pv), pPend: n.pPend, pQuiet: n.pQuiet, held: !!n.hold && n.hold === t.hold || (n.hold && (() => { let g = n.hold; while (g.up) g = g.up; let h = t.hold; while (h.up) h = h.up; return g === h; })()),
    dv: String(n.dv), dPend: n.dPend, face: !!n.face, pface: !!n.pface, lv: String(n.lv), init: n.init
  };
  if (process.env.DBGY) console.log("       steps", JSON.stringify(log), JSON.stringify(q.asks));
  return { state, shown: log.at(-1), asks: asks.concat(q.take()) };
}
test("committed verdict is not derivable from hold and lane state", async E => {
  const X = await pair(E, false);
  const E2 = await fresh(process.env.ENGINE || "./engine.js");
  const Y = await pair(E2, true);
  console.log("       X", JSON.stringify(X.state));
  console.log("       Y", JSON.stringify(Y.state));
  // v48: Y's verdict moved back to the screen's before anything revealed it, so its staging
  // went (pface): the two histories no longer meet in the same state here
  known("same state", JSON.stringify(X.state) === JSON.stringify(Y.state), true);
  eq("X: never revealed, waits for B (D-23)", X.shown, "false B0");
  eq("Y: revealed true stays (no backwards)", Y.shown, "true B1");
  eq("X asks each question once", X.asks, ["m1", "btrue"]);
  // v49: the rewrite unstages the netted verdict and drops what B computed in that frame:
  // B is back to no proposal, as before the netting (v48 re-asked the answered btrue)
  eq("Y asks", Y.asks, ["m1", "btrue", "bfalse", "m1"]);
});

const only = process.argv[2];
for (const [name, fn] of Object.entries(T)) {
  if (only && !name.includes(only)) continue;
  console.log(name);
  const E = await fresh(process.env.ENGINE || "./engine.js");
  try { await fn(E); } catch (e) { eq("threw", String(e.stack).split("\n").slice(0, 3).join(" / "), null); }
}
summary();
