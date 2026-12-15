// Minimal reproductions of the distinct failures found by running main's
// signals tests against v20 (engine frozen). node assess/repros.mjs
import { server, tick } from "../harness.js";
const fresh = () => import("../engine.js?" + Math.random());
const out = (name, got, main) => console.log(`${name}\n  v20 : ${JSON.stringify(got)}\n  main: ${JSON.stringify(main)}`);

// C2. A memo over latest() beside a plain read of the held source (D-22):
// inline, the reader tears (screen id 0 beside latest 1) and asks the screen's
// question; extracted into a memo it does neither.
for (const form of ["inline", "memo"]) {
  const E = await fresh(), q = server("q");
  const [id, setId] = E.createSignal(0);
  const v = E.createMemo(() => E.latest(id));
  const m = E.createMemo(() => q(`${id()}/${form === "inline" ? E.latest(id) : v()}`));
  await q.answer("0/0");
  const log = [];
  E.createRenderEffect(() => `${id()}|${m()}`, x => log.push(x));
  const t = E.action();
  t.run(() => setId(1));
  E.flush();
  out(`C2 ${form}: asks while the action holds id=1`, q.asks.slice(1), ["0/1", "1/1"]);
}

// C3. A reader that starts reading ahead of a hold already open (a branch
// switch by an unheld write) asks only the frame's question; no screen pass.
{
  const E = await fresh(), q = server("q");
  const [id, setId] = E.createSignal(0);
  const [on, setOn] = E.createSignal(false);
  const m = E.createMemo(() => (on() ? q(`${id()}/${E.latest(id)}/${id()}`) : "off"));
  E.createRenderEffect(m, () => {});
  const t = E.action();
  t.run(() => setId(1));
  E.flush();
  setOn(true);
  E.flush();
  out("C3 new ahead reader mid-hold: asks", q.asks, ["0/1/0"]);
}

// V1. One reveal lane per verdict: a reader asking on pending holds the
// reveal for every reader of that verdict, including a top-level read.
{
  const E = await fresh(), q = server("q");
  const [s, setS] = E.createSignal(0);
  const asker = E.createMemo(() => q(`ask:${E.isPending(s)}`));
  await q.answer("ask:false");
  const ind = [];
  E.createRenderEffect(asker, () => {});
  E.createRenderEffect(() => E.isPending(s), x => ind.push(x));
  const t = E.action();
  t.run(() => setS(1));
  E.flush();
  out("V1 indicator + top-level isPending while ask:true is out", [ind, E.isPending(s)], [[false, true], true]);
}

// C1. The landing re-asks a question the frame already asked: an async reader
// of id() beside a memo over isPending(id), id written by an action
// (async-reads-ahead-matrix "plainPlusMemo, isPending, action").
{
  const E = await fresh(), q = server("q");
  const [id, setId] = E.createSignal(0);
  const v = E.createMemo(() => `${E.isPending(id)}`);
  const m = E.createMemo(() => q(`${id()}/${v()}`));
  await q.answer("0/false");
  E.createRenderEffect(m, () => {});
  E.createRenderEffect(id, () => {});
  const t = E.action();
  t.run(() => setId(1));
  E.flush();
  await tick();
  for (const k of q.outstanding()) await q.answerOne(k, k), E.flush();
  t.end();
  await tick();
  E.flush();
  for (const k of q.outstanding()) await q.answerOne(k, k), E.flush();
  out("C1 asks after the action's write", q.asks.slice(1), ["0/true", "1/false"]);
}

// R1. A hold waits on a flight nobody reads any more: gating the reader away
// does not release the write.
{
  const E = await fresh(), q = server("q");
  const [s, setS] = E.createSignal(0);
  const [gate, setGate] = E.createSignal(true);
  const m = E.createMemo(() => q(`m:${s()}`));
  await q.answer("m:0");
  const log = [];
  E.createRenderEffect(() => (gate() ? m() : "closed"), () => {});
  E.createRenderEffect(s, x => log.push(x));
  setS(1);
  E.flush();
  setGate(false);
  E.flush();
  await tick();
  E.flush();
  out("R1 s shown after its only async reader is gated away", log.at(-1), 1);
}

// W1. A write outside the action to a node the action holds merges into the
// action's hold; memo and inline verdict forms disagree.
for (const form of ["inline", "memo"]) {
  const E = await fresh();
  const [s, set] = E.createSignal(2);
  const pending = form === "memo" ? E.createMemo(() => E.isPending(s)) : () => E.isPending(s);
  const log = [];
  E.createRenderEffect(() => (pending() ? "pending" : "F"), x => log.push(x));
  const t = E.action();
  t.run(() => set(3));
  E.flush();
  set(3); // outside: equals the action's write
  E.flush();
  out(`W1 ${form}: screen after an outside write equal to the held one`, log.at(-1), "F");
}

// T1. An answer resolved before a superseding write in the same tick is
// dropped: latest() of a memo over it has nothing to show.
{
  const E = await fresh();
  const asks = [];
  const [s, setS] = E.createSignal(1);
  const m1 = E.createMemo(() => { const v = 1 + s(); return new Promise(r => asks.push({ v, r })); });
  const c = E.createMemo(() => m1());
  E.createRenderEffect(() => { try { return E.latest(c); } catch { return "NotReady"; } }, () => {});
  E.flush();
  await tick();
  E.flush();
  for (const a of asks.splice(0)) a.r(a.v);
  setS(2);
  await tick();
  E.flush();
  let got;
  try { got = E.latest(c); } catch { got = "NotReady"; }
  out("T1 latest(c) after answer-then-reask in one tick", got, 2);
}

// L1. A guess under a memo that creates a child memo on every run livelocks
// (run in a child process with a time limit).
{
  const { spawnSync } = await import("node:child_process");
  const code = `const E = await import(${JSON.stringify(new URL("../engine.js", import.meta.url).href)});
const [o] = E.createSignal(false);
const shown = E.createMemo(() => (E.createMemo(() => !!o())() ? "yes" : "no"));
E.createRenderEffect(shown, () => {});
const t = E.action();
t.run(() => E.setOptimistic(o, true));
E.flush();
console.log("ok");`;
  const r = spawnSync(process.execPath, ["--input-type=module", "-e", code], { timeout: 4000, encoding: "utf8" });
  out("L1 guess under a child-creating memo", r.stdout.trim() || (r.signal ? "hangs (killed after 4 s)" : (r.stderr.match(/RangeError[^\n]*/) || ["error"])[0]), "ok");
}
