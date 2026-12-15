// S-57 (acceptance for the optimism layer, carried into the face work).
import { fresh, tick, server, eq, summary } from "./harness.js";
const T = {};
const test = (n, f) => (T[n] = f);

test("S-57 case 1: an ordinary write joins the guess's lane", async E => {
  const q = server("label");
  const [ordinary, setOrdinary] = E.createSignal(0, "ordinary");
  const [view] = E.createSignal(1, "view");
  const label = E.createMemo(() => q(String(1 + view() + ordinary())), "label");
  await q.answer("2", 2);
  q.take();
  const log = [];
  E.createRenderEffect(() => `${view()} ${ordinary()} ${label()}`, v => log.push(v), "span");
  E.flush();
  const act = E.action();
  act.run(() => E.setOptimistic(view, 5));
  E.flush();
  eq("1: the guess waits for its lane's label(5,0)", [log, q.take()], [["1 0 2"], ["6"]]);
  setOrdinary(10);
  E.flush();
  eq("2: held on the lane's re-ask", [log, q.take()], [["1 0 2"], ["16"]]);
  await q.answer("16", 16);
  E.flush();
  eq("3: write and lane reveal as one frame", log.at(-1), "5 10 16");
  eq("3: nothing re-asked", q.take(), []);
  await q.answer("6", 6).catch(() => {});
  E.flush();
  eq("4: superseded answer lands nothing", log.at(-1), "5 10 16");
  act.end();
  await tick();
  E.flush();
  eq("5: the guess ends: the revert asks label(1,10) and waits for it", [log.at(-1), q.take()], ["5 10 16", ["12"]]);
  await q.answer("12", 12);
  E.flush();
  eq("6: reverts with its derivation", log.at(-1), "1 10 12");
});

test("S-57 case ': sync derivation of a guess", async E => {
  const [ordinary, setOrdinary] = E.createSignal(0, "ordinary");
  const [view] = E.createSignal(1, "view");
  const label = E.createMemo(() => 1 + view() + ordinary(), "label");
  const log = [];
  E.createRenderEffect(() => `${view()} ${ordinary()} ${label()}`, v => log.push(v), "span");
  E.flush();
  const a = E.action();
  a.run(() => E.setOptimistic(view, 11));
  E.flush();
  eq("1: guess shows with its sync derivation", log.at(-1), "11 0 12");
  const b = E.action();
  b.run(() => setOrdinary(2));
  E.flush();
  eq("2: B's write is held", log.at(-1), "11 0 12");
  b.end();
  await tick();
  E.flush();
  eq("3: B lands: guess and truth combine", log.at(-1), "11 2 14");
  a.end();
  await tick();
  E.flush();
  eq("4: A ends: the guess reverts", log.at(-1), "1 2 4");
});

test("S-57 case 1, superseded answer first", async E => {
  const q = server("label");
  const [ordinary, setOrdinary] = E.createSignal(0, "ordinary");
  const [view] = E.createSignal(1, "view");
  const label = E.createMemo(() => q(String(1 + view() + ordinary())), "label");
  await q.answer("2", 2);
  q.take();
  const log = [];
  E.createRenderEffect(() => `${view()} ${ordinary()} ${label()}`, v => log.push(v), "span");
  E.flush();
  const act = E.action();
  act.run(() => E.setOptimistic(view, 5));
  E.flush();
  setOrdinary(10);
  E.flush();
  eq("asks", q.take(), ["6", "16"]);
  await q.answer("6", 6).catch(() => {});
  E.flush();
  eq("superseded answer reveals nothing", log, ["1 0 2"]);
  eq("and asks nothing", q.take(), []);
  await q.answer("16", 16);
  E.flush();
  eq("write and lane reveal as one frame", log.at(-1), "5 10 16");
});

test("two actions guess one slot: the guess lasts until the last body returns (D-33, D-34)", async E => {
  const q = server("label");
  const [view] = E.createSignal(1, "view");
  const label = E.createMemo(() => q(String(view())), "label");
  await q.answer("1", "L1");
  q.take();
  const log = [];
  E.createRenderEffect(() => `${E.latest(view)} ${label()}`, v => log.push(v), "span");
  E.flush();
  const a = E.action();
  const b = E.action();
  a.run(() => E.setOptimistic(view, 5));
  E.flush();
  await q.answer("5", "L5");
  b.run(() => E.setOptimistic(view, 8));
  E.flush();
  await q.answer("8", "L8");
  E.flush();
  eq("both guesses revealed", log.at(-1), "8 L8");
  q.take();
  a.end();
  await tick();
  E.flush();
  eq("ending one action keeps the guess", [log.at(-1), q.take()], ["8 L8", []]);
  b.end();
  await tick();
  E.flush();
  eq("the last body returns: the revert asks", q.take(), ["1"]);
  await q.answer("1", "L1");
  E.flush();
  eq("reverts", log.at(-1), "1 L1");
});

for (const readers of ["effect", "none"])
  test(`guess with ${readers === "effect" ? "only a direct render-effect reader" : "no readers"} reverts when its hold lands`, async E => {
    const [view] = E.createSignal(1, "view");
    const [other, setOther] = E.createSignal(0, "other");
    const log = [];
    if (readers === "effect") E.createRenderEffect(() => `${view()} ${other()}`, v => log.push(v));
    E.flush();
    const a = E.action();
    a.run(() => E.setOptimistic(view, 5));
    E.flush();
    a.end();
    await tick();
    if (readers === "effect") eq("reverts with no extra flush", log, ["1 0", "5 0", "1 0"]);
    eq("committed", [view.node.v, view.node.pv === E.NONE, view.node.dv === E.NONE], [1, true, true]);
    setOther(1);
    E.flush();
    if (readers === "effect") eq("later write", log.at(-1), "1 1");
  });

const only = process.argv[2];
for (const [name, fn] of Object.entries(T)) {
  if (only && !name.includes(only)) continue;
  console.log(name);
  const E = await fresh(process.env.ENGINE || "./engine.js");
  try { await fn(E); } catch (e) { eq("threw", String(e.stack).split("\n").slice(0, 3).join(" / "), null); }
}
summary();
